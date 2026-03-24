proc log_message {level message} {
    log local0.${level} "guardrails_common ${message}"
}

proc normalize_host {host_header} {
    if {$host_header eq ""} {
        return "__default__"
    }
    set normalized [string tolower [getfield $host_header ":" 1]]
    if {$normalized eq ""} {
        return "__default__"
    }
    return $normalized
}

proc unescape_dg_json {value} {
    if {$value eq ""} {
        return "{}"
    }
    return [string map {\\\" \" \\\\ \\} $value]
}

proc class_json_lookup {class_name key} {
    if {[class exists $class_name] == 0} {
        return ""
    }
    set raw [class lookup $key $class_name]
    if {$raw eq ""} {
        return ""
    }
    return [call guardrails_common_lib::unescape_dg_json $raw]
}

proc global_config_json {} {
    return [call guardrails_common_lib::class_json_lookup guardrails_globals config]
}

proc collector_state_json {} {
    return [call guardrails_common_lib::class_json_lookup guardrails_globals collector]
}

proc host_config_json {host_header} {
    set host_key [call guardrails_common_lib::normalize_host $host_header]
    set host_json [call guardrails_common_lib::class_json_lookup guardrails_host_configs $host_key]
    if {$host_json ne ""} {
        return $host_json
    }
    return [call guardrails_common_lib::class_json_lookup guardrails_host_configs __default__]
}

proc api_key_json {key_name} {
    return [call guardrails_common_lib::class_json_lookup guardrails_api_keys $key_name]
}

proc pattern_json {pattern_name} {
    return [call guardrails_common_lib::class_json_lookup guardrails_patterns $pattern_name]
}

proc require_json_cache {json_text} {
    set cache ""
    # Keep any JSON::root/JSON::get/JSON::object work in the same call scope that
    # receives this cache. Returning derived element handles across proc boundaries
    # caused a reproducible tmm crash during TASK-006 SSE debugging on TMOS 21.0.0.
    if {[catch {set cache [JSON::parse $json_text 4096]} err]} {
        call guardrails_common_lib::log_message err "json_parse_failed error=[string map {\r { } \n { }} $err]"
        return ""
    }
    return $cache
}

proc json_field {object key expected_type} {
    if {$object eq ""} {
        return ""
    }
    if {[catch {JSON::object type $object $key} actual_type]} {
        return ""
    }
    if {$actual_type ne $expected_type} {
        return ""
    }
    if {[catch {JSON::object get $object $key $expected_type} value]} {
        return ""
    }
    return $value
}
