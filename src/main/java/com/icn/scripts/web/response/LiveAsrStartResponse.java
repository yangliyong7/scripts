package com.icn.scripts.web.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Response body for {@code POST /asr/live}: the id of a running backend decode stream.
 * The browser then subscribes to {@code GET /asr/live/{id}} (Server-Sent Events) for subtitles.
 *
 * @author yangliyong
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class LiveAsrStartResponse {
    /** Opaque stream id used with {@code GET /asr/live/{id}}. */
    private String streamId;
    /** URL being transcribed (echoed back for the client's status line). */
    private String url;
}
