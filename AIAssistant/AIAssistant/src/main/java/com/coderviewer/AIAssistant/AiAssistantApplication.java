package com.coderviewer.AIAssistant;

import org.springframework.context.annotation.ComponentScan;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
@ComponentScan(basePackages = {"com.coderviewer.AIAssistant"})
public class AIAssistantApplication {

	public static void main(String[] args) {
		SpringApplication.run(AIAssistantApplication.class, args);
	}

}
