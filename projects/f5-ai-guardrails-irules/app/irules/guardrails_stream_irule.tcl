when RULE_INIT {
    set static::guardrails_stream_sideband_host "10.1.10.5"
    set static::guardrails_stream_sideband_port 18081
    set static::guardrails_stream_sideband_path "/backend/v1/scans"
    set static::guardrails_stream_block_body "{\"message\":{\"role\":\"assistant\",\"content\":\"Blocked by policy\"}}"
    set static::guardrails_stream_default_timeout 5000
    set static::guardrails_stream_default_collect 64
}

proc stream_json_escape {value} {
    return [string map {\\ \\\\ \" \\\" \n \\n \r \\r \t \\t} $value]
}

proc stream_parse_json_cache {json_text} {
    set cache ""
    if {[catch {set cache [JSON::parse $json_text 4096]}]} {
        return ""
    }
    return $cache
}

proc stream_json_value {object key expected_type default} {
    if {$object eq ""} {
        return $default
    }
    if {[catch {JSON::object type $object $key} actual_type]} {
        return $default
    }
    if {$actual_type ne $expected_type} {
        return $default
    }
    if {[catch {JSON::object get $object $key $expected_type} value]} {
        return $default
    }
    return $value
}

proc stream_json_bool {object key default} {
    if {$object eq ""} {
        return $default
    }
    if {[catch {JSON::object type $object $key} actual_type]} {
        return $default
    }

    if {$actual_type eq "boolean"} {
        if {[catch {JSON::object get $object $key boolean} value]} {
            return $default
        }
        return [expr {$value ? 1 : 0}]
    }

    if {$actual_type eq "string"} {
        set value [call guardrails_stream_irule::stream_json_value $object $key string ""]
        switch -- [string tolower $value] {
            1 - true - yes - on {
                return 1
            }
            default {
                return 0
            }
        }
    }

    return $default
}

proc stream_json_int {object key default} {
    if {$object eq ""} {
        return $default
    }
    if {[catch {JSON::object type $object $key} actual_type]} {
        return $default
    }
    if {$actual_type ne "int" && $actual_type ne "integer"} {
        return $default
    }
    if {[catch {JSON::object get $object $key $actual_type} value]} {
        return $default
    }
    return $value
}

proc stream_host_config_json {host_header} {
    set host_json [call guardrails_common_lib::host_config_json $host_header]
    if {$host_json eq ""} {
        set host_json [call guardrails_common_lib::global_config_json]
    }
    return $host_json
}

proc stream_global_config_json {} {
    return [call guardrails_common_lib::global_config_json]
}

proc stream_sideband_target {host_header} {
    set normalized_host [string tolower [getfield $host_header ":" 1]]
    if {$normalized_host eq "tests.local"} {
        return "10.1.10.5:18081"
    }
    return "${static::guardrails_stream_sideband_host}:${static::guardrails_stream_sideband_port}"
}

proc stream_object_text {object} {
    if {$object eq ""} {
        return ""
    }

    foreach key {content text value} {
        if {[catch {JSON::object type $object $key} actual_type]} {
            continue
        }

        switch -- $actual_type {
            string {
                return [call guardrails_stream_irule::stream_json_value $object $key string ""]
            }
            int -
            integer {
                return [call guardrails_stream_irule::stream_json_value $object $key $actual_type ""]
            }
            boolean {
                if {[call guardrails_stream_irule::stream_json_bool $object $key 0]} {
                    return "true"
                }
                return "false"
            }
            object {
                if {[catch {JSON::object get $object $key object} nested]} {
                    continue
                }
                set nested_text [call guardrails_stream_irule::stream_object_text $nested]
                if {$nested_text ne ""} {
                    return $nested_text
                }
            }
            array {
                if {[catch {JSON::object get $object $key array} nested_array]} {
                    continue
                }
                set nested_text [call guardrails_stream_irule::stream_array_text $nested_array]
                if {$nested_text ne ""} {
                    return $nested_text
                }
            }
        }
    }

    return ""
}

proc stream_array_text {array} {
    if {$array eq ""} {
        return ""
    }

    set parts [list]
    set size [JSON::array size $array]
    for {set idx 0} {$idx < $size} {incr idx} {
        set item_text ""
        if {![catch {JSON::array get $array $idx string} string_item]} {
            set item_text $string_item
        } elseif {![catch {JSON::array get $array $idx object} object_item]} {
            set item_text [call guardrails_stream_irule::stream_object_text $object_item]
        } elseif {![catch {JSON::array get $array $idx array} array_item]} {
            set item_text [call guardrails_stream_irule::stream_array_text $array_item]
        }
        if {$item_text ne ""} {
            lappend parts $item_text
        }
    }
    return [join $parts ""]
}

proc stream_extract_sse_text {body} {
    if {$body eq ""} {
        return ""
    }

    set fragments [list]
    set frame_lines [list]
    foreach raw_line [split $body "\n"] {
        set line [string trimright $raw_line "\r"]
        if {$line eq ""} {
            if {[llength $frame_lines] > 0} {
                set frame [join $frame_lines "\n"]
                set frame_lines [list]
                set fragment [call guardrails_stream_irule::stream_frame_fragment $frame]
                if {$fragment ne ""} {
                    lappend fragments $fragment
                }
            }
            continue
        }

        if {[string match ":*" $line]} {
            continue
        }
        if {[string match "event:*" $line]} {
            continue
        }
        if {![string match "data:*" $line]} {
            continue
        }

        set data [string trim [string range $line 5 end]]
        if {[string equal $data {[DONE]}]} {
            if {[llength $frame_lines] > 0} {
                set frame [join $frame_lines "\n"]
                set frame_lines [list]
                set fragment [call guardrails_stream_irule::stream_frame_fragment $frame]
                if {$fragment ne ""} {
                    lappend fragments $fragment
                }
            }
            break
        }
        lappend frame_lines $data
    }

    if {[llength $frame_lines] > 0} {
        set frame [join $frame_lines "\n"]
        set fragment [call guardrails_stream_irule::stream_frame_fragment $frame]
        if {$fragment ne ""} {
            lappend fragments $fragment
        }
    }

    return [join $fragments ""]
}

proc stream_frame_fragment {frame_json} {
    set cache [call guardrails_stream_irule::stream_parse_json_cache $frame_json]
    if {$cache eq ""} {
        return $frame_json
    }

    set root [JSON::root $cache]
    set object [JSON::get $root object]

    if {[call guardrails_stream_irule::stream_json_value $object o string ""] eq "append"} {
        set path [call guardrails_stream_irule::stream_json_value $object p string ""]
        if {$path eq "/message/content/parts/0"} {
            set text [call guardrails_stream_irule::stream_json_value $object v string ""]
            if {$text ne ""} {
                return $text
            }
        }
    }

    if {[call guardrails_stream_irule::stream_json_value $object o string ""] eq "patch"} {
        if {[catch {JSON::object type $object v} patch_type] == 0 && $patch_type eq "array"} {
            set patch_array [JSON::object get $object v array]
            set patch_text [call guardrails_stream_irule::stream_array_text $patch_array]
            if {$patch_text ne ""} {
                return $patch_text
            }
        }
    }

    if {[catch {JSON::object type $object choices} choices_type] == 0 && $choices_type eq "array"} {
        set choices [JSON::object get $object choices array]
        set size [JSON::array size $choices]
        set fragments [list]
        for {set idx 0} {$idx < $size} {incr idx} {
            set choice [JSON::array get $choices $idx object]
            if {[catch {JSON::object type $choice delta} delta_type] == 0 && $delta_type eq "object"} {
                set delta [JSON::object get $choice delta object]
                set fragment [call guardrails_stream_irule::stream_object_text $delta]
                if {$fragment ne ""} {
                    lappend fragments $fragment
                }
            }
            if {[catch {JSON::object type $choice message} message_type] == 0 && $message_type eq "object"} {
                set message [JSON::object get $choice message object]
                set fragment [call guardrails_stream_irule::stream_object_text $message]
                if {$fragment ne ""} {
                    lappend fragments $fragment
                }
            }
        }
        if {[llength $fragments] > 0} {
            return [join $fragments ""]
        }
    }

    if {[catch {JSON::object type $object response} response_type] == 0 && $response_type eq "object"} {
        set response [JSON::object get $object response object]
        if {[catch {JSON::object type $response output} output_type] == 0 && $output_type eq "array"} {
            set output [JSON::object get $response output array]
            set size [JSON::array size $output]
            set fragments [list]
            for {set idx 0} {$idx < $size} {incr idx} {
                set item [JSON::array get $output $idx object]
                if {[catch {JSON::object type $item content} content_type] == 0 && $content_type eq "array"} {
                    set content [JSON::object get $item content array]
                    set fragment [call guardrails_stream_irule::stream_array_text $content]
                    if {$fragment ne ""} {
                        lappend fragments $fragment
                    }
                } else {
                    set fragment [call guardrails_stream_irule::stream_object_text $item]
                    if {$fragment ne ""} {
                        lappend fragments $fragment
                    }
                }
            }
            if {[llength $fragments] > 0} {
                return [join $fragments ""]
            }
        }
    }

    return ""
}

proc stream_split_chunks {text chunk_size overlap} {
    set length [string length $text]
    if {$length <= 0} {
        return [list]
    }
    if {$chunk_size < 1} {
        set chunk_size 1
    }
    if {$overlap < 0} {
        set overlap 0
    }
    if {$overlap >= $chunk_size} {
        set overlap [expr {$chunk_size - 1}]
    }

    set chunks [list]
    set start 0
    while {$start < $length} {
        set end [expr {$start + $chunk_size}]
        if {$end > $length} {
            set end $length
        }
        lappend chunks [string range $text $start [expr {$end - 1}]]
        if {$end >= $length} {
            break
        }
        set start [expr {$end - $overlap}]
        if {$start <= 0 && $end <= $overlap} {
            set start $end
        }
    }
    return $chunks
}

proc stream_resolve_pattern_name {host_json} {
    if {$host_json eq ""} {
        return "response-stream-default"
    }

    set host_cache [call guardrails_common_lib::require_json_cache $host_json]
    if {$host_cache eq ""} {
        return "response-stream-default"
    }
    set host_root [JSON::root $host_cache]
    set host_object [JSON::get $host_root object]
    set configured [call guardrails_common_lib::json_field $host_object responseExtractors array]
    if {$configured ne ""} {
        set size [JSON::array size $configured]
        for {set idx 0} {$idx < $size} {incr idx} {
            set candidate [JSON::array get $configured $idx string]
            if {$candidate eq "response-stream-default"} {
                return $candidate
            }
        }
    }
    return "response-stream-default"
}

proc stream_sideband_bearer {pattern_name global_json} {
    set api_key_name ""
    set pattern_json [call guardrails_common_lib::pattern_json $pattern_name]
    if {$pattern_json ne ""} {
        set cache [call guardrails_common_lib::require_json_cache $pattern_json]
        if {$cache ne ""} {
            set root [JSON::root $cache]
            set object [JSON::get $root object]
            set api_key_name [call guardrails_common_lib::json_field $object apiKeyName string]
        }
    }

    if {$api_key_name ne ""} {
        set api_key_json [call guardrails_common_lib::api_key_json $api_key_name]
        if {$api_key_json ne ""} {
            set cache [call guardrails_common_lib::require_json_cache $api_key_json]
            if {$cache ne ""} {
                set root [JSON::root $cache]
                set object [JSON::get $root object]
                set key_value [call guardrails_common_lib::json_field $object key string]
                if {$key_value ne ""} {
                    return $key_value
                }
            }
        }
    }

    if {$global_json ne ""} {
        set global_cache [call guardrails_common_lib::require_json_cache $global_json]
        if {$global_cache ne ""} {
            set global_root [JSON::root $global_cache]
            set global_object [JSON::get $global_root object]
            set token [call guardrails_common_lib::json_field $global_object sidebandBearer string]
            if {$token ne ""} {
                return $token
            }
        }
    }

    return "Bearer local-guardrails-token"
}

proc stream_config_bool {json_text key default} {
    if {$json_text eq ""} {
        return $default
    }
    set cache [call guardrails_common_lib::require_json_cache $json_text]
    if {$cache eq ""} {
        return $default
    }
    set root [JSON::root $cache]
    set object [JSON::get $root object]
    return [call guardrails_stream_irule::stream_json_bool $object $key $default]
}

proc stream_config_string {json_text key default} {
    if {$json_text eq ""} {
        return $default
    }
    set cache [call guardrails_common_lib::require_json_cache $json_text]
    if {$cache eq ""} {
        return $default
    }
    set root [JSON::root $cache]
    set object [JSON::get $root object]
    return [call guardrails_stream_irule::stream_json_value $object $key string $default]
}

proc stream_config_int {json_text key default} {
    if {$json_text eq ""} {
        return $default
    }
    set cache [call guardrails_common_lib::require_json_cache $json_text]
    if {$cache eq ""} {
        return $default
    }
    set root [JSON::root $cache]
    set object [JSON::get $root object]
    return [call guardrails_stream_irule::stream_json_int $object $key $default]
}

proc stream_build_scan_input {text} {
    set escaped_text [call guardrails_stream_irule::stream_json_escape $text]
    return "{\"message\":{\"content\":\"${escaped_text}\"}}"
}

proc stream_block_response {} {
    HTTP::respond 200 content $static::guardrails_stream_block_body "Connection" "close" "Content-Type" "application/json; charset=utf-8"
}

proc stream_inspect_assembled_text {assembled_text pattern_name global_json host_header chunk_size overlap collect_full_enabled final_enabled} {
    if {$assembled_text eq ""} {
        return ""
    }

    if {$collect_full_enabled} {
        set wrapped_input [call guardrails_stream_irule::stream_build_scan_input $assembled_text]
        return [call guardrails_stream_irule::stream_sideband_scan $pattern_name $wrapped_input $global_json $host_header]
    }

    set last_outcome ""
    foreach chunk [call guardrails_stream_irule::stream_split_chunks $assembled_text $chunk_size $overlap] {
        set wrapped_chunk [call guardrails_stream_irule::stream_build_scan_input $chunk]
        set outcome [call guardrails_stream_irule::stream_sideband_scan $pattern_name $wrapped_chunk $global_json $host_header]
        if {[call guardrails_stream_irule::stream_should_block $outcome]} {
            return $outcome
        }
        set last_outcome $outcome
    }

    if {$final_enabled} {
        set wrapped_final [call guardrails_stream_irule::stream_build_scan_input $assembled_text]
        set final_outcome [call guardrails_stream_irule::stream_sideband_scan $pattern_name $wrapped_final $global_json $host_header]
        if {[call guardrails_stream_irule::stream_should_block $final_outcome]} {
            return $final_outcome
        }
        set last_outcome $final_outcome
    }

    return $last_outcome
}

proc stream_sideband_scan {pattern_name input_text global_json host_header} {
    set bearer [call guardrails_stream_irule::stream_sideband_bearer $pattern_name $global_json]
    set escaped_input [call guardrails_stream_irule::stream_json_escape $input_text]
    set body "{\"input\":\"${escaped_input}\",\"configOverrides\":{},\"forceEnabled\":[],\"disabled\":[],\"verbose\":false}"
    set sideband_addr [call guardrails_stream_irule::stream_sideband_target $host_header]
    set sideband_host [getfield $sideband_addr ":" 1]
    set sideband_port [getfield $sideband_addr ":" 2]
    set request "POST ${static::guardrails_stream_sideband_path} HTTP/1.1\r\n"
    append request "Host: ${sideband_host}:${sideband_port}\r\n"
    append request "User-Agent: njs-sideband/1.0\r\n"
    append request "Authorization: ${bearer}\r\n"
    append request "Connection: close\r\n"
    append request "Content-Type: application/json\r\n"
    append request "Content-Length: [string length $body]\r\n\r\n"
    append request $body

    if {[catch {set conn [connect -timeout $static::guardrails_stream_default_timeout -idle 10 $sideband_addr]} conn_err]} {
        log local0.warn "guardrails_stream_irule connect_failed error=[string map {\r { } \n { }} $conn_err]"
        return ""
    }

    if {[send -timeout $static::guardrails_stream_default_timeout -status send_status $conn $request] <= 0} {
        catch {close $conn}
        log local0.warn "guardrails_stream_irule send_failed status=${send_status}"
        return ""
    }

    set response [recv -timeout $static::guardrails_stream_default_timeout -status recv_status $conn]
    catch {close $conn}
    if {$response eq ""} {
        log local0.warn "guardrails_stream_irule recv_failed status=${recv_status}"
        return ""
    }

    set response_body $response
    set header_break [string first "\r\n\r\n" $response]
    if {$header_break >= 0} {
        set response_body [string range $response [expr {$header_break + 4}] end]
    } else {
        set header_break [string first "\n\n" $response]
        if {$header_break >= 0} {
            set response_body [string range $response [expr {$header_break + 2}] end]
        }
    }

    set cache [call guardrails_stream_irule::stream_parse_json_cache $response_body]
    if {$cache ne ""} {
        set root [JSON::root $cache]
        set object [JSON::get $root object]
        set result ""
        if {[catch {JSON::object type $object result} result_type] == 0 && $result_type eq "object"} {
            set result [JSON::object get $object result object]
            set outcome [call guardrails_common_lib::json_field $result outcome string]
            if {$outcome ne ""} {
                return [string tolower $outcome]
            }
        }
        set top_outcome [call guardrails_common_lib::json_field $object outcome string]
        if {$top_outcome ne ""} {
            return [string tolower $top_outcome]
        }
    }

    if {[regexp {\"outcome\"\s*:\s*\"([^\"]+)\"} $response_body -> outcome]} {
        return [string tolower $outcome]
    }

    return ""
}

when HTTP_REQUEST priority 100 {
    set tss_request_host [HTTP::host]
    set tss_request_uri [HTTP::uri]
}

when HTTP_RESPONSE priority 100 {
    set tss_stream_collecting 0
    set content_type [HTTP::header value Content-Type]
    if {[string first "text/event-stream" [string tolower $content_type]] < 0} {
        return
    }

    if {![info exists tss_request_host]} {
        set tss_request_host ""
    }
    if {![info exists tss_request_uri]} {
        set tss_request_uri ""
    }

    set host_header $tss_request_host
    set tss_host_json [call guardrails_stream_irule::stream_host_config_json $host_header]
    if {$tss_host_json eq ""} {
        return
    }
    set tss_global_json [call guardrails_stream_irule::stream_global_config_json]
    set tss_stream_enabled [call guardrails_stream_irule::stream_config_bool $tss_host_json responseStreamEnabled 1]
    if {!$tss_stream_enabled} {
        return
    }

    set tss_buffering_mode [string tolower [call guardrails_stream_irule::stream_config_string $tss_host_json responseStreamBufferingMode "buffer"]]
    set tss_pattern_name [call guardrails_stream_irule::stream_resolve_pattern_name $tss_host_json]
    set tss_chunk_size [call guardrails_stream_irule::stream_config_int $tss_host_json responseStreamChunkSize 2048]
    if {$tss_chunk_size < 1} {
        set tss_chunk_size 2048
    }
    set tss_chunk_overlap [call guardrails_stream_irule::stream_config_int $tss_host_json responseStreamChunkOverlap 128]
    if {$tss_chunk_overlap < 0} {
        set tss_chunk_overlap 0
    }
    if {$tss_chunk_overlap >= $tss_chunk_size} {
        set tss_chunk_overlap [expr {$tss_chunk_size - 1}]
    }
    set tss_collect_full_enabled [call guardrails_stream_irule::stream_config_bool $tss_host_json responseStreamCollectFullEnabled 0]
    set tss_final_enabled [call guardrails_stream_irule::stream_config_bool $tss_host_json responseStreamFinalEnabled 1]
    set tss_chunk_gating_enabled [call guardrails_stream_irule::stream_config_bool $tss_host_json responseStreamChunkGatingEnabled 0]
    set tss_transport_mode "buffer"
    if {$tss_buffering_mode eq "passthrough"} {
        if {$tss_chunk_gating_enabled} {
            set tss_transport_mode "chunk_gated"
        } else {
            set tss_transport_mode "passthrough"
        }
    }

    set tss_stream_collecting 1
    set tss_stream_assembled_body ""
    set response_length [HTTP::header value Content-Length]
    if {$tss_transport_mode eq "buffer"} {
        if {$response_length ne "" && [string is integer -strict $response_length] && $response_length > 0} {
            HTTP::collect $response_length
        } else {
            HTTP::collect
        }
    } else {
        if {$response_length ne "" && [string is integer -strict $response_length] && $response_length > 0 && $response_length < $tss_chunk_size} {
            set tss_stream_collect_size $response_length
        } else {
            set tss_stream_collect_size $tss_chunk_size
        }
        log local0.notice "guardrails_stream_irule stream_transport_mode=${tss_transport_mode} host=${tss_request_host} uri=${tss_request_uri} chunk_size=${tss_stream_collect_size} chunk_gating=${tss_chunk_gating_enabled}"
        HTTP::collect $tss_stream_collect_size
    }
}

when HTTP_RESPONSE_DATA priority 100 {
    if {![info exists tss_stream_collecting] || !$tss_stream_collecting} {
        return
    }

    set tss_stream_collecting 0
    set stream_body [HTTP::payload]
    if {$stream_body eq ""} {
        HTTP::release
        return
    }

    if {![info exists tss_transport_mode]} {
        set tss_transport_mode "buffer"
    }
    if {$tss_transport_mode eq "buffer"} {
        set assembled_text [call guardrails_stream_irule::stream_extract_sse_text $stream_body]
        if {$assembled_text eq ""} {
            HTTP::release
            return
        }

        set outcome [call guardrails_stream_irule::stream_inspect_assembled_text $assembled_text $tss_pattern_name $tss_global_json $tss_request_host $tss_chunk_size $tss_chunk_overlap $tss_collect_full_enabled $tss_final_enabled]
        if {[call guardrails_stream_irule::stream_should_block $outcome]} {
            call guardrails_stream_irule::stream_block_response
            return
        }
    } else {
        # Keep a private copy of the upstream body so chunk-gated and
        # passthrough-style inspection can scan the assembled SSE text while
        # the client receives each released chunk.
        append tss_stream_assembled_body $stream_body
        set assembled_text [call guardrails_stream_irule::stream_extract_sse_text $tss_stream_assembled_body]
        if {$assembled_text ne ""} {
            set outcome [call guardrails_stream_irule::stream_inspect_assembled_text $assembled_text $tss_pattern_name $tss_global_json $tss_request_host $tss_chunk_size $tss_chunk_overlap $tss_collect_full_enabled $tss_final_enabled]
            if {[call guardrails_stream_irule::stream_should_block $outcome]} {
                log local0.notice "guardrails_stream_irule stream_transport_block mode=${tss_transport_mode} host=${tss_request_host} uri=${tss_request_uri} outcome=${outcome}"
                reject
                return
            }
        }

        if {![info exists tss_stream_collect_size] || $tss_stream_collect_size < 1} {
            set tss_stream_collect_size $tss_chunk_size
        }
        set tss_stream_collecting 1
        HTTP::release
        HTTP::collect $tss_stream_collect_size
        return
    }

    HTTP::release
}

proc stream_should_block {outcome} {
    if {$outcome eq ""} {
        return 0
    }
    switch -- $outcome {
        cleared {
            return 0
        }
        flagged -
        redacted {
            return 1
        }
        default {
            return 1
        }
    }
}
