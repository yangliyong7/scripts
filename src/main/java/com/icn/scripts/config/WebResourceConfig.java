package com.icn.scripts.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * All web pages and assets live on the classpath under src/main/resources/static,
 * which Spring Boot serves from "/" by default. Only the root URL redirect remains here.
 */
@Configuration
public class WebResourceConfig implements WebMvcConfigurer {

    private final AppProperties props;

    public WebResourceConfig(AppProperties props) {
        this.props = props;
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        // spelling-trainer.backup.html still fetches sentence.txt from the site root;
        // the canonical data lives in classpath:/data/ (src/main/resources/data).
        registry.addResourceHandler("/sentence.txt")
                .addResourceLocations("classpath:/data/");
    }

    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        registry.addRedirectViewController("/", props.getIndexRedirect());
    }
}
