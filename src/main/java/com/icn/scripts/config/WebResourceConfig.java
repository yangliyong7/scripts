package com.icn.scripts.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * All web pages and assets live on the classpath under src/main/resources/static,
 * which Spring Boot serves from "/" by default (Spring Boot forwards "/" to
 * static/index.html). Only the /sentence.txt alias remains here.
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
        // Root "/" is served by static/index.html (Spring Boot's welcome page).
        String target = props.getIndexRedirect();
        if (target != null && !target.isBlank() && !"/index.html".equals(target)) {
            registry.addRedirectViewController("/", target);
        }
    }
}
