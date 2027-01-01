package com.icn.scripts.config;

import java.util.concurrent.ThreadPoolExecutor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.aop.interceptor.AsyncUncaughtExceptionHandler;
import org.springframework.aop.interceptor.SimpleAsyncUncaughtExceptionHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.AsyncConfigurer;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

/**
 * 全系统异步线程池统一配置（{@code @Async} 用）。
 *
 * <p>为什么要有这个配置类：以前各处直接 {@code new Thread(...)} / 裸 Executors，
 * 线程名乱、没有上限、相互之间没法统一观察；这里定义一个默认池 + 一个"重任务"池，
 * 以后任何后台任务都注入对应的 {@code @Qualifier} 池，不再自己搓线程。
 *
 * <p>两个池：
 * <ul>
 *   <li>{@code applicationTaskExecutor}（默认）——小任务，core 2 / max 8 / 队列 200。</li>
 *   <li>{@code heavyTaskExecutor}（重任务）——CPU/磁盘密集型（如向量重算 ~190s、300% CPU），
 *       core 1 / max 2 / 队列 8，拒绝策略走 CallerRuns 会拖住请求线程，所以这里用 AbortPolicy
 *       让 @Async 直接抛出（调用方 catch 后记日志即可），避免把 Tomcat 线程拖死。</li>
 * </ul>
 *
 * @author yangliyong
 */
@Configuration
@EnableAsync
public class AsyncConfig implements AsyncConfigurer {

    private static final Logger LOG = LoggerFactory.getLogger(AsyncConfig.class);

    public static final String DEFAULT_EXECUTOR = "applicationTaskExecutor";
    public static final String HEAVY_EXECUTOR = "heavyTaskExecutor";

    /** 默认池：轻任务（发个通知、写条日志、小 IO）。 */
    @Bean(name = DEFAULT_EXECUTOR)
    public ThreadPoolTaskExecutor applicationTaskExecutor() {
        ThreadPoolTaskExecutor ex = new ThreadPoolTaskExecutor();
        ex.setCorePoolSize(2);
        ex.setMaxPoolSize(8);
        ex.setQueueCapacity(200);
        ex.setKeepAliveSeconds(60);
        ex.setThreadNamePrefix("app-async-");
        ex.setWaitForTasksToCompleteOnShutdown(true);
        ex.setAwaitTerminationSeconds(5);
        ex.setRejectedExecutionHandler(new ThreadPoolExecutor.AbortPolicy());
        ex.initialize();
        return ex;
    }

    /** 重任务池：一次只跑 1 个（max 2 兜底），排队等；超了直接拒绝（调用方会 catch）。 */
    @Bean(name = HEAVY_EXECUTOR)
    public ThreadPoolTaskExecutor heavyTaskExecutor() {
        ThreadPoolTaskExecutor ex = new ThreadPoolTaskExecutor();
        ex.setCorePoolSize(1);
        ex.setMaxPoolSize(2);
        ex.setQueueCapacity(8);
        ex.setKeepAliveSeconds(120);
        ex.setThreadNamePrefix("heavy-");
        // 关机不强杀正在跑的任务（向量重算写到一半被砍会留半截 vocab_vector 行）
        ex.setWaitForTasksToCompleteOnShutdown(true);
        ex.setAwaitTerminationSeconds(300);
        ex.setRejectedExecutionHandler(new ThreadPoolExecutor.AbortPolicy());
        ex.initialize();
        return ex;
    }

    /** @Async 默认走默认池。 */
    @Override
    public java.util.concurrent.Executor getAsyncExecutor() {
        return applicationTaskExecutor();
    }

    /** @Async 方法抛出的未捕获异常：统一记 ERROR，而不是吞掉。 */
    @Override
    public AsyncUncaughtExceptionHandler getAsyncUncaughtExceptionHandler() {
        return new SimpleAsyncUncaughtExceptionHandler() {
            @Override
            public void handleUncaughtException(Throwable ex, java.lang.reflect.Method method, Object... params) {
                LOG.error("async task failed: {}#{} - {}", method.getDeclaringClass().getSimpleName(),
                        method.getName(), ex.toString(), ex);
            }
        };
    }
}
