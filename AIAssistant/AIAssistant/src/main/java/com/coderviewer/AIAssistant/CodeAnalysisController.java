
package com.coderviewer.AIAssistant;

import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class CodeAnalysisController {
    @CrossOrigin(origins = "http://localhost:3000")
    @PostMapping("/analyze")
    public AnalysisResponse analyzeCode(@RequestBody CodeSubmission submission) {
        System.out.println("--- Backend received a request! Code: " + submission.getCode() + " ---");

        AnalysisResponse response = new AnalysisResponse();
        response.styleIssues = new String[]{"[SUCCESS!] Variable 'i' is declared but never used."};
        response.potentialBugs = new String[]{"[SUCCESS!] This loop might run indefinitely."};
        response.complexityScore = "B- (Good)";
        

        System.out.println("The code is not aligned with the Best Practices.");
        System.out.println("Adds some more functions ");
        System.out.println("--- Backend is sending a successful response! ---");
        return response;
    }
}