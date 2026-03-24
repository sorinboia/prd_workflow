when RULE_INIT {
    set static::guardrails_response_max_collect 1048576
    set static::guardrails_sideband_host "10.1.10.5"
    set static::guardrails_sideband_port 18081
    set static::guardrails_sideband_path "/backend/v1/scans"
    set static::guardrails_block_body "{\"message\":{\"role\":\"assistant\",\"content\":\"Blocked by policy\"}}"
}

proc response_json_escape {value} {
    return [string map {\\ \\\\ \" \\\" \n \\n \r \\r \t \\t} $value]
}

proc response_sideband_scan {input_text} {
    set escaped_input [call guardrails_response_irule::response_json_escape $input_text]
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
        log local0.warn "guardrails_response_irule connect_failed error=[string map {\r { } \n { }} $conn_err]"
        return ""
    }

    if {[send -timeout 3000 -status send_status $conn $request] <= 0} {
        catch {close $conn}
        log local0.warn "guardrails_response_irule send_failed status=${send_status}"
        return ""
    }

    set response [recv -timeout 3000 -status recv_status $conn]
    catch {close $conn}
    if {$response eq ""} {
        log local0.warn "guardrails_response_irule recv_failed status=${recv_status}"
        return ""
    }
    return $response
}

proc response_sideband_body {sideband_response} {
    set idx [string first "\r\n\r\n" $sideband_response]
    if {$idx >= 0} {
        return [string range $sideband_response [expr {$idx + 4}] end]
    }
    set idx [string first "\n\n" $sideband_response]
    if {$idx >= 0} {
        return [string range $sideband_response [expr {$idx + 2}] end]
    }
    return $sideband_response
}

proc response_sideband_outcome {sideband_response} {
    set body [call guardrails_response_irule::response_sideband_body $sideband_response]
    foreach candidate [list $body $sideband_response] {
        if {$candidate eq ""} {
            continue
        }
        if {[regexp -nocase {"?outcome"?[[:space:]]*:[[:space:]]*"([^"]+)"} $candidate -> outcome]} {
            return [string tolower $outcome]
        }
    }
    return ""
}

proc response_scanner_match_pairs {sideband_response} {
    set pairs {}
    set body [call guardrails_response_irule::response_sideband_body $sideband_response]
    foreach candidate [list $body $sideband_response] {
        if {$candidate eq ""} {
            continue
        }
        if {![regexp -nocase {"?type"?[[:space:]]*:[[:space:]]*"regex"} $candidate]} {
            continue
        }

        set match_triplets [regexp -all -inline {"?matches"?[[:space:]]*:[[:space:]]*\[\[(\d+),(\d+)\]\]} $candidate]
        for {set i 0} {$i < [llength $match_triplets]} {incr i 3} {
            set raw_start [lindex $match_triplets [expr {$i + 1}]]
            set raw_end [lindex $match_triplets [expr {$i + 2}]]
            if {$raw_start <= 0 || $raw_end <= 0 || $raw_end < $raw_start} {
                return ""
            }

            set start [expr {$raw_start - 1}]
            if {$start < 0} {
                set start 0
            }
            set end $raw_end
            if {$end <= ($start + 1)} {
                set end [expr {$start + 1}]
            }
            lappend pairs [list $start $end]
        }

        set single_matches [regexp -all -inline {"?match"?[[:space:]]*:[[:space:]]*\{[[:space:]]*"start"[[:space:]]*:[[:space:]]*(\d+)[[:space:]]*,[[:space:]]*"end"[[:space:]]*:[[:space:]]*(\d+)[[:space:]]*\}} $candidate]
        for {set i 0} {$i < [llength $single_matches]} {incr i 3} {
            set raw_start [lindex $single_matches [expr {$i + 1}]]
            set raw_end [lindex $single_matches [expr {$i + 2}]]
            if {$raw_start <= 0 || $raw_end <= 0 || $raw_end < $raw_start} {
                return ""
            }

            set start [expr {$raw_start - 1}]
            if {$start < 0} {
                set start 0
            }
            set end $raw_end
            if {$end <= ($start + 1)} {
                set end [expr {$start + 1}]
            }
            lappend pairs [list $start $end]
        }

        if {[llength $pairs] > 0} {
            return $pairs
        }
    }

    if {[llength $pairs] == 0} {
        return ""
    }
    return $pairs
}

proc response_redact_body {body extracted_text sideband_response} {
    if {$body eq "" || $extracted_text eq ""} {
        return ""
    }

    set pairs [call guardrails_response_irule::response_scanner_match_pairs $sideband_response]
    if {$pairs eq ""} {
        return ""
    }

    set masked_text $extracted_text
    set sorted_pairs [lsort -decreasing -integer -index 0 $pairs]
    foreach pair $sorted_pairs {
        set start [lindex $pair 0]
        set end [lindex $pair 1]
        if {$start < 0 || $end <= $start} {
            return ""
        }
        set masked_text [call guardrails_redaction_lib::replace_range $masked_text $start $end "*"]
    }

    set content_index [string first $extracted_text $body]
    if {$content_index < 0} {
        return ""
    }

    set content_end [expr {$content_index + [string length $extracted_text]}]
    return [call guardrails_redaction_lib::replace_range $body $content_index $content_end $masked_text]
}

when HTTP_RESPONSE {
    set resp_guardrails_skip 0
    if {![info exists resp_guardrails_host]} {
        set resp_guardrails_host ""
    }
    if {![info exists resp_guardrails_uri]} {
        set resp_guardrails_uri ""
    }
    log local0.notice "guardrails_response_irule response_event status=[HTTP::status] host=$resp_guardrails_host uri=$resp_guardrails_uri"
    if {[lsearch -exact {204 304} [HTTP::status]] >= 0} {
        return
    }
    if {[HTTP::header exists Content-Type]} {
        set content_type [string tolower [HTTP::header value Content-Type]]
        if {[string match "*text/event-stream*" $content_type]} {
            set resp_guardrails_skip 1
            return
        }
    }
    HTTP::collect $static::guardrails_response_max_collect
}

when HTTP_REQUEST {
    set resp_guardrails_host [HTTP::host]
    set resp_guardrails_uri [HTTP::uri]
}

when HTTP_RESPONSE_DATA {
    if {[info exists resp_guardrails_skip] && $resp_guardrails_skip} {
        return
    }
    if {![info exists resp_guardrails_host]} {
        set resp_guardrails_host ""
    }
    if {![info exists resp_guardrails_uri]} {
        set resp_guardrails_uri ""
    }
    log local0.notice "guardrails_response_irule response_data_event host=$resp_guardrails_host uri=$resp_guardrails_uri"
    set payload [HTTP::payload]
    set response_text [call guardrails_json_lib::extract_response_text $payload]
    if {$response_text eq ""} {
        HTTP::header replace X-Guardrails-Response-Action pass
        log local0.notice "guardrails_response_irule action=pass reason=no_extract host=$resp_guardrails_host uri=$resp_guardrails_uri"
        HTTP::release
        return
    }

    set sideband_response [call guardrails_response_irule::response_sideband_scan $response_text]
    set outcome [call guardrails_response_irule::response_sideband_outcome $sideband_response]
    if {$outcome eq ""} {
        set sideband_excerpt [string range $sideband_response 0 220]
        log local0.warn "guardrails_response_irule parse_failed host=$resp_guardrails_host uri=$resp_guardrails_uri sideband_excerpt=[string map {\r { } \n { }} $sideband_excerpt]"
        HTTP::header replace X-Guardrails-Response-Action pass
        log local0.notice "guardrails_response_irule action=pass reason=sideband_fail host=$resp_guardrails_host uri=$resp_guardrails_uri"
        HTTP::release
        return
    }

    log local0.notice "guardrails_response_irule debug response_text=${response_text} outcome=${outcome}"

    if {$outcome eq "flagged"} {
        log local0.notice "guardrails_response_irule action=block host=$resp_guardrails_host uri=$resp_guardrails_uri"
        HTTP::respond 200 content $static::guardrails_block_body "Content-Type" "application/json; charset=utf-8" "X-Guardrails-Response-Action" "block"
        return
    }

    if {$outcome eq "redacted"} {
        set updated_payload [call guardrails_response_irule::response_redact_body $payload $response_text $sideband_response]
        if {$updated_payload eq ""} {
            log local0.warn "guardrails_response_irule redact_failed host=$resp_guardrails_host uri=$resp_guardrails_uri"
            HTTP::respond 200 content $static::guardrails_block_body "Content-Type" "application/json; charset=utf-8" "X-Guardrails-Response-Action" "block"
            return
        }

        if {$updated_payload ne $payload} {
            HTTP::payload replace 0 [HTTP::payload length] $updated_payload
            HTTP::header replace Content-Length [string length $updated_payload]
            catch {HTTP::header remove Transfer-Encoding}
            HTTP::header replace X-Guardrails-Response-Action redact
            log local0.notice "guardrails_response_irule action=redact host=$resp_guardrails_host uri=$resp_guardrails_uri"
        } else {
            HTTP::header replace X-Guardrails-Response-Action pass
            log local0.notice "guardrails_response_irule action=pass reason=unchanged host=$resp_guardrails_host uri=$resp_guardrails_uri"
        }

        HTTP::release
        return
    }

    if {$outcome eq "cleared"} {
        HTTP::header replace X-Guardrails-Response-Action pass
        log local0.notice "guardrails_response_irule action=pass host=$resp_guardrails_host uri=$resp_guardrails_uri"
        HTTP::release
        return
    }

    log local0.warn "guardrails_response_irule unexpected_outcome=${outcome} host=$resp_guardrails_host uri=$resp_guardrails_uri"
    HTTP::respond 200 content $static::guardrails_block_body "Content-Type" "application/json; charset=utf-8" "X-Guardrails-Response-Action" "block"
}
