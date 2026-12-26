package com.icn.scripts.vocab;

import com.icn.scripts.config.AsyncConfig;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

/**
 * 向量重算（后台任务）。
 *
 * <p>为什么必须是独立的 Bean 而不能写在 {@code VocabService} 里：
 * {@code @Async} 靠 Spring 代理生效，**同一个类内部自调用不走代理**，注解会静默失效
 * （变成同步跑 190 秒，把新增单词的请求卡死）。拆成独立 Bean 后，
 * {@code VocabService} 注入它再调用，才真正异步。
 *
 * <p>线程从 {@link AsyncConfig#HEAVY_EXECUTOR} 重任务池里拿（core 1 / max 2 / 队列 8），
 * 不再自己 {@code new Thread}。
 *
 * @author yangliyong
 */
@Service
public class VectorRebuildService {

    private static final Logger LOG = LoggerFactory.getLogger(VectorRebuildService.class);
    /** gen_vectors 正常 ~190s，给 15 分钟兜底。 */
    private static final long TIMEOUT_SECONDS = 900;

    /** 同一个时刻只允许一个重算在跑：连点新增不应起两个 node 进程互相覆盖 vectors.js。 */
    private static final AtomicBoolean RUNNING = new AtomicBoolean(false);

    /**
     * 异步重算 {@code js/vectors.js}（对齐 GET /api/vocab/all 的 id 序）。
     *
     * <p>调用方（{@link VocabService#create}）不等结果；重算失败只写日志，
     * 不影响新增本身。任务已在进行中时直接返回。
     */
    @Async(AsyncConfig.HEAVY_EXECUTOR)
    public void rebuildAsync() {
        if (!RUNNING.compareAndSet(false, true)) {
            LOG.info("vectors rebuild already running; this add-event is coalesced (next add will trigger again)");
            return;
        }
        long t0 = System.currentTimeMillis();
        try {
            Path root = Paths.get("").toAbsolutePath();
            Path script = root.resolve("tools/vocab/gen_vectors.js");
            Path nodeModules = root.resolve("tools/vocab/node_modules");
            if (!Files.isRegularFile(script) || !Files.isDirectory(nodeModules)) {
                LOG.warn("vectors rebuild skipped: {} or node_modules not found", script);
                return;
            }
            // transformers 会顺带 require sharp，其 libvips 需要显式 LD_LIBRARY_PATH
            String lib = root.resolve("tools/vocab/node_modules/@img/sharp-libvips-linux-x64/lib").toString();
            // systemd 服务没有 nvm 的 PATH，node 必须用绝对路径（找不到再退回 "node"）
            String nodeBin = "node";
            for (String c : new String[]{"/root/.nvm/versions/node/v22.22.3/bin/node", "/usr/bin/node", "/usr/local/bin/node"}) {
                if (Files.isExecutable(Paths.get(c))) { nodeBin = c; break; }
            }
            ProcessBuilder pb = new ProcessBuilder(nodeBin, "gen_vectors.js");
            pb.directory(root.resolve("tools/vocab").toFile());
            pb.environment().put("LD_LIBRARY_PATH", lib + (System.getenv("LD_LIBRARY_PATH") == null ? "" : ":" + System.getenv("LD_LIBRARY_PATH")));
            pb.environment().put("LOCAL_MODEL_PATH", "/var/www/vocab/model/");
            pb.redirectErrorStream(true);

            Process p = pb.start();
            StringBuilder out = new StringBuilder();
            // 读干输出，避免管道写满把子进程卡死
            try (BufferedReader r = new BufferedReader(new InputStreamReader(p.getInputStream()))) {
                String line;
                while ((line = r.readLine()) != null) {
                    if (out.length() < 4000) {
                        out.append(line).append('\n');
                    }
                }
            }
            boolean finished = p.waitFor(TIMEOUT_SECONDS, java.util.concurrent.TimeUnit.SECONDS);
            if (!finished) {
                p.destroyForcibly();
                LOG.warn("vectors rebuild TIMEOUT after {}s, killed; output so far: {}", TIMEOUT_SECONDS,
                        tail(out.toString()));
                return;
            }
            int code = p.exitValue();
            long ms = System.currentTimeMillis() - t0;
            if (code == 0) {
                LOG.info("vectors rebuild OK in {} ms: {}", ms, tail(out.toString()));
            } else {
                LOG.warn("vectors rebuild failed (exit {}, {} ms): {}", code, ms, tail(out.toString()));
            }
        } catch (Exception ex) {
            LOG.warn("vectors rebuild error: {}", ex.toString(), ex);
        } finally {
            RUNNING.set(false);
        }
    }

    /** 日志只保留尾部，避免把 190 秒的进度条全刷进日志。 */
    private static String tail(String s) {
        String t = s == null ? "" : s.trim().replace('\n', ' ');
        return t.length() <= 600 ? t : "…" + t.substring(t.length() - 600);
    }
}
