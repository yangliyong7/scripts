package com.icn.scripts.web.response;

import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Message pushed over the live ASR WebSocket after each decode window.
 * Serialized as {@code {"done":[{"startMs":..,"endMs":..,"text":".."}], "partial":".."}}:
 * "done" carries newly-stable segments to commit as final caption lines, "partial" is the
 * still-in-progress tail to render as a tentative line.
 *
 * @author yangliyong
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AsrStreamMessage {
    /** Newly-stable segments to commit; may be empty. */
    private List<AsrSegment> done;
    /** In-progress tail text; may be empty. */
    private String partial;
}
