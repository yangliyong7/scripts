package com.icn.scripts.cache;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.lang.reflect.Method;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.reflect.MethodSignature;
import org.springframework.core.DefaultParameterNameDiscoverer;
import org.springframework.expression.Expression;
import org.springframework.expression.spel.standard.SpelExpressionParser;
import org.springframework.expression.spel.support.StandardEvaluationContext;
import org.springframework.stereotype.Component;

/**
 * 拦截 {@link AudioCached} 方法：按 SpEL 组 key，用一块共享的、按字节加权(≈64MB)的 Caffeine 缓存做
 * 原子读取——命中直接返回，未命中才执行原方法(回源有道 / 合成 Kokoro)。
 *
 * <p>缓存值为 {@code byte[]}。原方法返回 {@code null}(上游失败)时 {@code cache.get(key, loader)}
 * 不会写入，故失败不缓存、下次自动重试；同一 key 并发只放行一次 loader(单飞)。
 */
@Aspect
@Component
public class AudioCacheAspect {

    /** 音频缓存内存上限：约 64 MiB，按每条 mp3 字节数加权，超出走 TinyLFU(近似 LRU)淘汰。 */
    private static final long CACHE_MAX_BYTES = 64L * 1024 * 1024;

    private final Cache<String, byte[]> cache = Caffeine.newBuilder()
            .maximumWeight(CACHE_MAX_BYTES)
            .weigher((String key, byte[] audio) -> audio.length)
            .build();

    private final SpelExpressionParser spel = new SpelExpressionParser();
    private final DefaultParameterNameDiscoverer paramNames = new DefaultParameterNameDiscoverer();
    /** 表达式解析有成本，按表达式串缓存已编译的 Expression。 */
    private final Map<String, Expression> exprCache = new ConcurrentHashMap<>();

    @Around("@annotation(audioCached)")
    public Object around(ProceedingJoinPoint pjp, AudioCached audioCached) throws Throwable {
        Method method = ((MethodSignature) pjp.getSignature()).getMethod();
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
