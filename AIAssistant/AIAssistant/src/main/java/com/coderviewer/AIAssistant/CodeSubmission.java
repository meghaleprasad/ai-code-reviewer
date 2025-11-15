package com.coderviewer.AIAssistant;

public class CodeSubmission {
    private String code;

    // GETTER: Allows Spring to read the value.
    public String getCode() {
        return this.code;
    }

    // SETTER: Allows Spring to write the incoming value into the object.
    public void setCode(String code) {
        this.code = code;
    }
}