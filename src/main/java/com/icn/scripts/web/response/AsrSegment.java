package com.icn.scripts.web.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * One committed (stable) subtitle segment sent over the live ASR WebSocket.
 * Serialized as {@code {"startMs":..,"endMs":..,"text":".."}}.
 *
 * @author yangliyong
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AsrSegment {
    /** Segment start time, milliseconds from stream start. */
    private int startMs;
    /** Segment end time, milliseconds from stream start. */
    private int endMs;
    /** Recognized text of the segment. */
    private String text;
}
