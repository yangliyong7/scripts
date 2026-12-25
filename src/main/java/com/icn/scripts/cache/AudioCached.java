package com.icn.scripts.cache;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 声明式给返回 {@code byte[]} 的音频取数方法套一层 Caffeine 缓存，由 {@link AudioCacheAspect} 拦截。
 *
 * <p>不是 Spring 的 {@code @Cacheable}——切面内部走 {@code cache.get(key, loader)}，因此保留三点
 * Spring 缓存抽象给不了的性质：同一 key 并发只回源一次（原子加载）、失败(null)不写缓存、按字节加权淘汰。
 *
 * <p>只能标在<b>独立 Spring bean 的 public 方法</b>上且<b>被别的 bean 调用</b>——同类自调用不过代理，
 * 缓存会失效。这也是为什么要抽 {@code PronounceService} 而不是直接标在 controller 私有方法上。
 *
 * <pre>{@code
 * @AudioCached(key = "(#type==1?'uk:':'us:') + #word.toLowerCase()")
 * public byte[] pronounce(String word, int type) { ... }
 * }</pre>
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@Documented
public @interface AudioCached {

    /**
     * 缓存 key 的 SpEL 表达式，方法入参按名字作为变量可用（依赖 spring-boot-starter-parent 默认开的
     * {@code -parameters} 编译参数）。解析结果 {@code toString()} 即最终 key；解析为 null 直接报错。
     */
    String key();
}
