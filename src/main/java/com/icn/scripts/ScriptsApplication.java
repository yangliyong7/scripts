package com.icn.scripts;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/**
 * @author yangliyong
 */
@SpringBootApplication
@ConfigurationPropertiesScan
public class ScriptsApplication {
    public static void main(String[] args) {
        SpringApplication.run(ScriptsApplication.class, args);
    }
}
