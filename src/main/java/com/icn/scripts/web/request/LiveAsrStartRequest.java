package com.icn.scripts.web.request;

import lombok.Data;

/** Request body for {@code POST /asr/live}: the stream URL (HLS m3u8 or icecast mp3).
 *
 * @author yangliyong
 */
@Data
public class LiveAsrStartRequest {
    /** Radio stream URL, e.g. https://sk.cri.cn/am846.m3u8 */
    private String url;

    public String url() {
        return url;
    }
}
