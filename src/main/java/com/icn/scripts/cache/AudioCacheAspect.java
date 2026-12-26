package com.icn.scripts.cache;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Weigher;
import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.reflect.MethodSignature;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.DefaultParameterNameDiscoverer;
import org.springframework.expression.Expression;
import org.springframework.expression.spel.standard.SpelExpressionParser;
import org.springframework.expression.spel.support.StandardEvaluationContext;
import org.springframework.stereotype.Component;

/**
 * 拦截 {@link AudioCached} 方法：按注解上的 淘汰算法/过期时长/时间单位/容量 建对应的 Caffeine 缓存，
 * 用 SpEL 组 key 做原子读取——命中直接返回，未命中才执行原方法(回源有道 / 合成 Kokoro)。
 *
 * <p>缓存粒度：默认每个标注方法一份缓存(按方法签名)；显式同名 {@code name} 则多方法共用一份
 * (以首次注册的配置为准)。缓存值为 {@code byte[]}；原方法返回 {@code null}(上游失败)时
 * {@code cache.get(key, loader)} 不会写入，故失败不缓存、下次自动重试；同一 key 并发只放行一次 loader。
 *
 * @author yangliyong
 */
@Aspect
@Component
public class AudioCacheAspect {

    private static final Logger LOG = LoggerFactory.getLogger(AudioCacheAspect.class);

    /** 缓存实例容器：cacheName -> 构建好的 Caffeine。 */
    private final Map<String, Cache<String, byte[]>> caches = new ConcurrentHashMap<>();
    /** 记录每个 cacheName 是用哪份配置建的，用于同名不同配置时告警。 */
    private final Map<String, String> cacheConfigSig = new ConcurrentHashMap<>();

    private final SpelExpressionParser spel = new SpelExpressionParser();
    private final DefaultParameterNameDiscoverer paramNames = new DefaultParameterNameDiscoverer();
    private final Map<String, Expression> exprCache = new ConcurrentHashMap<>();

    @Around("@annotation(audioCached)")
    public Object around(ProceedingJoinPoint pjp, AudioCached audioCached) throws Throwable {
        Method method = ((MethodSignature) pjp.getSignature()).getMethod();
        Cache<String, byte[]> cache = caches.computeIfAbsent(
                cacheName(method, audioCached), n -> buildCache(n, audioCached));
        String key = buildKey(audioCached.key(), method, pjp.getArgs());

        // Caffeine.get(key, loader): 单飞 + null 不缓存。loader 里调用被注解方法本体。
        return cache.get(key, k -> {
            try {
                return (byte[]) pjp.proceed();
            } catch (RuntimeException | Error e) {
                throw e;                       // 运行时异常照常抛出，不缓存
            } catch (Throwable t) {
                throw new IllegalStateException("@AudioCached method failed: " + k, t);
            }
        });
    }

    private String cacheName(Method method, AudioCached ann) {
        if (!ann.name().isEmpty()) {
            return ann.name();
        }
        return method.getDeclaringClass().getName() + '#' + method.getName() + '('
                + Arrays.stream(method.getParameterTypes()).map(Class::getName)
                        .collect(Collectors.joining(",")) + ')';
    }

    private Cache<String, byte[]> buildCache(String name, AudioCached ann) {
        String sig = configSig(ann);
        String prev = cacheConfigSig.putIfAbsent(name, sig);
        if (prev != null && !prev.equals(sig)) {
            LOG.warn("@AudioCached name '{}' 已被另一种配置创建({})，本次方法配置({})被忽略——同名缓存请用相同配置",
                    name, prev, sig);
        }

        Caffeine<String, byte[]> b;
        if (ann.maxWeight() > 0) {
            b = Caffeine.newBuilder()
                    .weigher((Weigher<String, byte[]>) (k, v) -> v.length)
                    .maximumWeight(ann.maxWeight());
        } else {
            @SuppressWarnings("unchecked")
            Caffeine<String, byte[]> cast = (Caffeine<String, byte[]>) (Caffeine<?, ?>) Caffeine.newBuilder();
            b = cast;
            if (ann.maxSize() > 0) {
                b.maximumSize(ann.maxSize());
            }
        }

        if (ann.expire() > 0) {
            switch (ann.eviction()) {
                case LRU_EXPIRE:
                    b.expireAfterAccess(ann.expire(), ann.timeUnit());
                    break;
                case TTL_EXPIRE:
                    b.expireAfterWrite(ann.expire(), ann.timeUnit());
                    break;
                case TINY_LFU:
                    LOG.debug("@AudioCached '{}' eviction=TINY_LFU，expire={} 被忽略(不按时间过期)",
                            name, ann.expire());
                    break;
                default:
                    LOG.debug("@AudioCached '{}' eviction={} 未知，忽略 expire", name, ann.eviction());
                    break;
            }
        }

        Cache<String, byte[]> built = b.build();
        LOG.debug("@AudioCached 构建缓存 name={} eviction={} expire={}{} maxWeight={} maxSize={}",
                name, ann.eviction(), ann.expire(),
                ann.expire() > 0 ? ann.timeUnit() : "", ann.maxWeight(), ann.maxSize());
        return built;
    }

    /** 配置的指纹，用于检测"同名不同配置"。 */
    private String configSig(AudioCached ann) {
        return ann.eviction() + "|" + ann.expire() + ann.timeUnit() + "|w" + ann.maxWeight() + "|s" + ann.maxSize();
    }

    private String buildKey(String expr, Method method, Object[] args) {
        Expression expression = exprCache.computeIfAbsent(expr, spel::parseExpression);
        String[] names = paramNames.getParameterNames(method);
        // key 表达式是代码里的编译期常量(可信)，方法入参只作为变量数据注入、不会被当作表达式解析，故无注入风险。
        StandardEvaluationContext ctx = new StandardEvaluationContext();
        if (names != null) {
            for (int i = 0; i < names.length && i < args.length; i++) {
                ctx.setVariable(names[i], args[i]);
            }
        }
        Object v = expression.getValue(ctx);
        if (v == null) {
            throw new IllegalStateException("@AudioCached key '" + expr + "' resolved to null");
        }
        return v.toString();
    }
}
