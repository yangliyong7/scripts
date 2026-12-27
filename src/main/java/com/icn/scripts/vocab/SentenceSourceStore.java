package com.icn.scripts.vocab;

import com.icn.scripts.config.AppProperties;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 例句源文件回写（后台改例句时把新句子同步回 {@code src/main/resources/data/*.txt}）。
 *
 * <p>为什么必须回写：例句源文件是 {@code tools/sync_sentences.py} 的输入，
 * 每次 {@code tools/deploy_vocab.sh} 都会以 txt 为准覆盖 MySQL 的 {@code vocab_word.sentence}。
 * 后台只改库、不同步 txt 的话，页面改的例句会在下次 deploy 被旧 txt 盖回去。
 *
 * <p>两个源文件的优先级与 {@code sync_sentences.py} 一致：{@code sentence.txt} 优先于
 * {@code pre-sentence.txt}。一个词在哪个文件里就从哪个文件改（同名词以 sentence.txt 为准），
 * 都没有该词时写 {@code pre-sentence.txt}（新词一律加那里）。
 *
 * <p>只改该词的例句正文，保留 {@code word: } 前缀与行序；找不到就按字母序插入一行。
 * 写文件用「先写临时文件再原子替换」，并带进程内锁，避免并发保存把文件写坏。
 *
 * @author yangliyong
 */
@Service
public class SentenceSourceStore {

    private static final Logger LOG = LoggerFactory.getLogger(SentenceSourceStore.class);

    /** 与 tools/sync_sentences.py 的 SENTENCE_FILES 顺序一致（越靠前优先级越低）。 */
    private static final String[] SENTENCE_FILES = {"pre-sentence.txt", "sentence.txt"};
    private static final String DATA_DIR = "src/main/resources/data";

    private final AppProperties props;
    /** 单实例串行化写文件（本服务只有一个实例；多实例同时写同一份 txt 需要外部协调，这里兜住常见的并发保存）。 */
    private final Object writeLock = new Object();

    public SentenceSourceStore(AppProperties props) {
        this.props = props;
    }

    /**
     * 把 {@code word} 的例句写回源文件。成功返回 {@code null}，失败返回错误描述（不抛异常，
     * 调用方据此决定是否提示，但绝不影响已写库的结果）。
     */
    public String writeBack(String word, String sentence) {
        String w = word == null ? "" : word.trim();
        String s = sentence == null ? "" : sentence.replace("\r", " ").replace("\n", " ").trim();
        if (w.isEmpty()) {
            return "单词为空，跳过例句回写";
        }
        synchronized (writeLock) {
            try {
                Path[] files = resolveFiles();
                for (Path f : files) {
                    List<String> lines = readLines(f);
                    for (int i = 0; i < lines.size(); i++) {
                        String line = lines.get(i);
                        int c = line.indexOf(':');
                        if (c > 0 && line.substring(0, c).trim().equalsIgnoreCase(w)) {
                            String head = line.substring(0, c);
                            String next = head + ": " + s;
                            if (next.equals(line)) {
                                return null;
                            }
                            lines.set(i, next);
                            writeLines(f, lines);
                            LOG.info("sentence write-back: {} updated in {}", w, f.getFileName());
                            return null;
                        }
                    }
                }
                // 两个文件都没有该词 -> 插到 pre-sentence.txt 的字母序位置
                Path target = files[0];
                List<String> lines = readLines(target);
                String entry = w + ": " + s;
                int at = lines.size();
                for (int i = 0; i < lines.size(); i++) {
                    String line = lines.get(i);
                    int c = line.indexOf(':');
                    if (c > 0 && line.substring(0, c).trim().compareToIgnoreCase(w) > 0) {
                        at = i;
                        break;
                    }
                }
                lines.add(at, entry);
                writeLines(target, lines);
                LOG.info("sentence write-back: {} inserted at line {} of {}", w, at + 1, target.getFileName());
                return null;
            } catch (Exception ex) {
                LOG.warn("sentence write-back failed for {}: {}", w, ex.toString());
                return "例句源文件回写失败：" + ex.getMessage();
            }
        }
    }

    /** 解析两个例句源文件的路径（按优先级升序；不存在的文件用 null 占位）。 */
    private Path[] resolveFiles() throws IOException {
        Path root = projectRoot();
        Path dir = root.resolve(DATA_DIR);
        List<Path> out = new ArrayList<>();
        for (String name : SENTENCE_FILES) {
            out.add(dir.resolve(name));
        }
        if (!Files.isDirectory(dir)) {
            throw new IOException("例句源目录不存在: " + dir);
        }
        return out.toArray(new Path[0]);
    }

    /** 服务运行时工作目录是项目根（systemd WorkingDirectory / 本地 mvnw 启动都一样）；找不到就退回绝对路径。 */
    private Path projectRoot() {
        Path cwd = Paths.get("").toAbsolutePath().normalize();
        if (Files.isDirectory(cwd.resolve(DATA_DIR))) {
            return cwd;
        }
        return Paths.get(props.getContentRoot()).toAbsolutePath().normalize();
    }

    private static List<String> readLines(Path f) throws IOException {
        if (!Files.isRegularFile(f)) {
            return new ArrayList<>();
        }
        return new ArrayList<>(Files.readAllLines(f, StandardCharsets.UTF_8));
    }

    private static void writeLines(Path f, List<String> lines) throws IOException {
        StringBuilder sb = new StringBuilder();
        for (String l : lines) {
            sb.append(l).append('\n');
        }
        Path tmp = f.resolveSibling(f.getFileName().toString() + ".tmp");
        Files.write(tmp, sb.toString().getBytes(StandardCharsets.UTF_8));
        try {
            Files.move(tmp, f, java.nio.file.StandardCopyOption.REPLACE_EXISTING,
                    java.nio.file.StandardCopyOption.ATOMIC_MOVE);
        } catch (java.nio.file.AtomicMoveNotSupportedException e) {
            Files.move(tmp, f, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        }
    }
}
