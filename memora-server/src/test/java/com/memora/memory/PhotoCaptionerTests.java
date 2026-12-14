package com.memora.memory;

import java.io.IOException;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PhotoCaptionerTests {
    private static final class Local extends PhotoCaptioner {
        int calls;
        Local() { super(new ObjectMapper(), "http://127.0.0.1", "offline"); }
        @Override Caption translate(String title, String description, String target) {
            calls++;
            if (target.equals("zh")) {
                assertThat(title).isEqualTo("Lake");
                assertThat(description).isEqualTo("A quiet lake");
                return new Caption(title, description, "湖泊", "平静的湖泊");
            }
            assertThat(title).isEqualTo("湖泊");
            assertThat(description).isEqualTo("平静的湖泊");
            return new Caption(title, description, "Lake", "A quiet lake");
        }
    }

    @Test void repairsOnlyTheMissingLocaleAndRespectsDisplayLanguage() throws Exception {
        var local = new Local();
        var zh = local.localized("zh", "Lake", "A quiet lake", "湖泊", "A quiet lake");
        assertThat(zh).isEqualTo(new PhotoCaptioner.Caption("湖泊", "照片：平静的湖泊", "Lake", "A quiet lake"));
        var en = local.localized("en", "", "平静", "湖泊", "平静的湖泊");
        assertThat(en).isEqualTo(new PhotoCaptioner.Caption("Lake", "Photo: A quiet lake", "湖泊", "平静的湖泊"));
        assertThat(local.calls).isEqualTo(2);
    }

    @Test void validBilingualAndUnusableResultsNeverAskForTranslation() throws Exception {
        var local = new Local();
        assertThat(local.localized("en", "Lake", "A quiet lake", "湖泊", "平静的湖泊").title()).isEqualTo("Lake");
        assertThatThrownBy(() -> local.localized("zh", "A".repeat(121), "A quiet lake", "湖泊", ""))
                .isInstanceOf(IOException.class);
        assertThat(local.calls).isZero();
    }
}
