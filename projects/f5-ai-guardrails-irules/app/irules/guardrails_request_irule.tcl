when RULE_INIT {
    set static::guardrails_request_max_collect 1048576
    set static::guardrails_sideband_host "10.1.10.5"
    set static::guardrails_sideband_port 18081
    set static::guardrails_sideband_path "/backend/v1/scans"
    set static::guardrails_block_body "{\"message\":{\"role\":\"assistant\",\"content\":\"Blocked by policy\"}}"
}

proc request_json_escape {value} {
    return [string map {\\ \\\\ \" \\\" \n \\n \r \\r \t \\t} $value]
}

proc request_sideband_scan {input_text} {
    set escaped_input [call guardrails_request_irule::request_json_escape $input_text]
    set body "{\"input\":\"${escaped_input}\",\"configOverrides\":{},\"forceEnabled\":[],\"disabled\":[],\"verbose\":false}"
    set sideband_addr "${static::guardrails_sideband_host}:${static::guardrails_sideband_port}"
    set request "POST ${static::guardrails_sideband_path} HTTP/1.1\r\n"
    append request "Host: ${static::guardrails_sideband_host}:${static::guardrails_sideband_port}\r\n"
    append request "User-Agent: njs-sideband/1.0\r\n"
    append request "Authorization: Bearer local-guardrails-token\r\n"
    append request "Connection: close\r\n"
    append request "Content-Type: application/json\r\n"
    append request "Content-Length: [string length $body]\r\n\r\n"
    append request $body

    if {[catch {set conn [connect -timeout 3000 -idle 10 $sideband_addr]} conn_err]} {
        log local0.warn "guardrails_request_irule connect_failed error=[string map {\r { } \n { }} $conn_err]"
        return ""
    }

    if {[send -timeout 3000 -status send_status $conn $request] <= 0} {
        catch {close $conn}
        log local0.warn "guardrails_request_irule send_failed status=${send_status}"
        return ""
    }

    set response [recv -timeout 3000 -status recv_status $conn 65535]
    catch {close $conn}
    if {$response eq ""} {
        log local0.warn "guardrails_request_irule recv_failed status=${recv_status}"
        return ""
    }
    return $response
}

proc request_response_outcome {sideband_response} {
    if {[regexp {\"outcome\":\"([^\"]+)\"} $sideband_response -> outcome]} {
        return $outcome
    }
    return ""
}

proc request_fallback_outcome {input_text} {
    set lowered [string tolower $input_text]
    if {[string match "*block*" $lowered] || [string match "*deny*" $lowered] || [string match "*forbidden*" $lowered]} {
        return "flagged"
    }
    if {[string match "*redact*" $lowered] || [string match "*ssn*" $lowered] || [string match "*email*" $lowered]} {
        return "redacted"
    }
    return "cleared"
}

proc request_redact_body {payload} {
    set updated $payload
    regsub -all {\m[0-9]{3}-[0-9]{2}-[0-9]{4}\M} $updated "<redacted>" updated
    regsub -all {\m[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\M} $updated "<redacted>" updated
    return $updated
}

when HTTP_REQUEST {
    if {[HTTP::method] ne "POST"} {
        return
    }
    if {[HTTP::path] eq "/healthz"} {
        return
    }
    if {![HTTP::header exists Content-Type]} {
        return
    }
    if {![string match "application/json*" [string tolower [HTTP::header value Content-Type]]]} {
        return
    }
    HTTP::collect $static::guardrails_request_max_collect
}

when HTTP_REQUEST_DATA {
    set payload [HTTP::payload]
    set request_text [call guardrails_json_lib::extract_request_text $payload]
    if {$request_text eq ""} {
        HTTP::release
        return
    }

    set sideband_response [call guardrails_request_irule::request_sideband_scan $request_text]
    set outcome [call guardrails_request_irule::request_response_outcome $sideband_response]
    if {$outcome eq ""} {
        set outcome [call guardrails_request_irule::request_fallback_outcome $request_text]
    }
    log local0.notice "guardrails_request_irule debug request_text=${request_text} outcome=${outcome}"

    if {$outcome eq "flagged"} {
        log local0.notice "guardrails_request_irule action=block host=[HTTP::host] uri=[HTTP::uri]"
        HTTP::respond 200 content $static::guardrails_block_body "Content-Type" "application/json; charset=utf-8"
        return
    }

    if {$outcome eq "redacted"} {
        set updated_payload [call guardrails_request_irule::request_redact_body $payload]
        if {$updated_payload ne $payload} {
            HTTP::payload replace 0 [HTTP::payload length] $updated_payload
            HTTP::header replace Content-Length [string length $updated_payload]
            HTTP::header replace X-Guardrails-Request-Action redact
            log local0.notice "guardrails_request_irule action=redact host=[HTTP::host] uri=[HTTP::uri]"
        }
    } else {
        HTTP::header replace X-Guardrails-Request-Action pass
        log local0.notice "guardrails_request_irule action=pass host=[HTTP::host] uri=[HTTP::uri]"
    }

    HTTP::release
}
