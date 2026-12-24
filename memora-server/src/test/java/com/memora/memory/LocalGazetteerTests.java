package com.memora.memory;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static org.junit.jupiter.api.Assertions.*;

class LocalGazetteerTests {
    @Test
    void addressSearchToleratesOrderAndAccentsButPreservesHouseNumbers(@TempDir Path root) throws IOException {
        Files.writeString(root.resolve("places.tsv"), """
                -1\t12 Garden Avenue Eastport\t41\t-70\tCafé Violet\t紫色咖啡馆\t12 Garden Avenue
                -1\t123 Garden Avenue Eastport\t42\t-70\tCafé Violet\t123 Garden Avenue
                -1\t12 Garden Avenue Westport\t43\t-70\tBook Shop\t12 Garden Avenue
                -1\t例市花园路12号\t38\t115\t示例咖啡店
                """);
        var index = new LocalGazetteer(root.toString());
        var matches = index.search("EASTPORT, 12 Garden Ave.", "", false);
        assertEquals(1,matches.size());
        assertEquals("Café Violet",matches.getFirst().label());
        assertEquals(2,index.search("12 Garden Avenue","",true).size());
        assertEquals(2,index.search("cafe violet","",false).size());
        assertEquals(1,index.search("紫色咖啡馆","",false).size());
        assertEquals("示例咖啡店",index.search("例市花园路12号","",false).getFirst().label());
        assertTrue(index.search("13 Garden Ave","",false).isEmpty());
        assertTrue(index.search("12","",false).stream().noneMatch(p -> p.area().startsWith("123")));
        assertTrue(index.search("Eastport 12 Garden Ave","",true).isEmpty());
        assertTrue(index.search("856 Unknown Road Toronto","",false).isEmpty());
        assertTrue(index.search("Toronto","",false).getFirst().city());
    }
}
