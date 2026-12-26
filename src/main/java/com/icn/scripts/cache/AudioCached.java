package com.icn.scripts.cache;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.util.concurrent.TimeUnit;

/**
 * 声明式给返回 {@code byte[]} 的音频取数方法套一层 Caffeine 缓存，由 {@link AudioCacheAspect} 拦截。
 *
 * <p>不是 Spring 的 {@code @Cacheable}——切面内部走 {@code cache.get(key, loader)}，因此保留三点
 * Spring 缓存抽象给不了的性质：同一 key 并发只回源一次(原子加载)、失败(null)不写缓存、按字节加权淘汰。
 * 支持在注解上配 淘汰算法 / 过期时长 / 时间单位 / 容量上限，见下方属性。
 *
 * <p>只能标在<b>独立 Spring bean 的 public 方法</b>上且<b>被别的 bean 调用</b>——同类自调用不过代理，
 * 缓存会失效。这也是为什么要抽 {@code PronounceService} 而不是直接标在 controller 私有方法上。
 *
 * <pre>{@code
 * // 默认：64MB 字节加权 TinyLFU，不过期
 * @AudioCached(key = "(#type==1?'uk:':'us:') + #word.toLowerCase()")
 * public byte[] pronounce(String word, int type) { ... }
 *
 * // 30 天未被访问即过期，兜底 128MB 权重
 * @AudioCached(key = "...", eviction = Eviction.LRU_EXPIRE, expire = 30,
 *              timeUnit = TimeUnit.DAYS, maxWeight = 128 * 1024 * 1024)
 * public byte[] tts(String text, String voice, String speed, boolean uk) { ... }
 * }</pre>
 *
 * @author yangliyong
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

    /**
     * 缓存实例名。留空(默认)时按<b>方法签名</b>隔离，每个标注方法独占一份缓存。
     * 多个方法显式填同一个 {@code name} 则共用同一份缓存与配置(以<b>首个被调用</b>的方法的注解配置为准，
     * 其它方法的配置会被忽略——切面会 log 一次 WARN)。
     */
    String name() default "";

    /** 淘汰/过期算法，见 {@link Eviction}。 */
    Eviction eviction() default Eviction.TINY_LFU;

    /**
     * 过期时长，配合 {@link #timeUnit()}。仅当 {@link #eviction()} 是 {@code LRU_EXPIRE}
     * 或 {@code TTL_EXPIRE} 时生效；0 表示<b>不按时间过期</b>（只按容量/权重淘汰）。
     */
    long expire() default 0L;

    /** 时间单位，默认天。 */
    TimeUnit timeUnit() default TimeUnit.DAYS;

    /**
     * 按字节加权的容量上限（音频 mp3 字节数之和）。超过按 {@link #eviction()} 的策略淘汰。
     * 默认 64 MiB；设为 0 表示<b>不按权重限制</b>，此时若 {@link #maxSize()} 也 <=0 就是无界缓存(慎用)。
     */
    long maxWeight() default 64L * 1024 * 1024;

    /**
     * 按条数的容量上限。仅当 {@link #maxWeight()} <= 0 时生效（Caffeine 不允许 maximumSize/Weight 并存）。
     * 默认 0，即"未启用"。
     */
    long maxSize() default 0L;

    /** 音频缓存淘汰算法，映射到 Caffeine 的三条正交开关(容量 + 时间)。
 *
 * @author yangliyong
 */
    enum Eviction {
        /** Caffeine 原生：纯按容量/权重走 Window-TinyLFU(近似 LFU)，不看时间。适合内容不变的音频。 */
        TINY_LFU,
        /** {@code expireAfterAccess}：一段时间没被访问就过期，等同于"LRU + 容量兜底"。 */
        LRU_EXPIRE,
        /** {@code expireAfterWrite}：从写入起固定时长后过期，等同于"固定 TTL + 容量兜底"。 */
        TTL_EXPIRE
    }
}
