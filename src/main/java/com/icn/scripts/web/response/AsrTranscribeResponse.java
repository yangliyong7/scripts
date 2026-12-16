package com.icn.scripts.web.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Response body for {@code POST /asr/transcribe}: the recognized text for the whole clip.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AsrTranscribeResponse {
    /** Transcribed text (empty string on silence/failure). */
    private String text;
}
