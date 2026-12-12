package com.memora.media;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "memora.media.directory=target/no-media-installed")
@AutoConfigureMockMvc
class MediaControllerTests {
    @Autowired MockMvc mvc;
    private static final String MEDIA = "/api/v1/media";

    @Test
    void requiresSignInAndCsrfForPreviews() throws Exception {
        mvc.perform(get(MEDIA)).andExpect(status().isUnauthorized());
        mvc.perform(multipart(MEDIA + "/voice").file("file", wave()).with(csrf()))
                .andExpect(status().isUnauthorized());
        mvc.perform(multipart(MEDIA + "/pdf").file("file", "%PDF-".getBytes()).with(user("alice")))
                .andExpect(status().isForbidden());
    }

    @Test
    void serverWithoutToolsSupportsTextNotesAndReportsCapabilities() throws Exception {
        mvc.perform(get(MEDIA).with(user("alice"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.pdf").value(false)).andExpect(jsonPath("$.voice").value(false));
        post("pdf", "%PDF-1.4".getBytes(), 503);
        post("voice", wave(), 503);
    }

    @Test
    void inputLimitsAndMediaContentAreCheckedBeforeLaunchingAnyTool() throws Exception {
        post("pdf", new byte[0], 400);
        post("pdf", "invalid".getBytes(), 415);
        post("pdf", new byte[10 * 1024 * 1024 + 1], 413);
        post("voice", new byte[44], 415);
        post("voice", new byte[44 + 32000 * 90 + 2], 413);
        byte[] audio = wave();
        audio[45] = 0;
        post("voice", audio, 422);
        audio[24] = 1;
        post("voice", audio, 415);
    }

    private void post(String kind, byte[] input, int code) throws Exception {
        mvc.perform(multipart(MEDIA + "/" + kind).file("file", input).with(user("alice")).with(csrf()))
                .andExpect(status().is(code));
    }

    private byte[] wave() {
        return ByteBuffer.allocate(46).order(ByteOrder.LITTLE_ENDIAN)
                .put("RIFF".getBytes()).putInt(38).put("WAVEfmt ".getBytes()).putInt(16)
                .putShort((short) 1).putShort((short) 1).putInt(16000).putInt(32000)
                .putShort((short) 2).putShort((short) 16).put("data".getBytes()).putInt(2)
                .putShort((short) 1024).array();
    }
}
