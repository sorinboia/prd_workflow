proc extract_request_text {json_text} {
    set cache [call guardrails_common_lib::require_json_cache $json_text]
    if {$cache eq ""} {
        return ""
    }

    set root [JSON::root $cache]
    set object [JSON::get $root object]

    set prompt [call guardrails_common_lib::json_field $object prompt string]
    if {$prompt ne ""} {
        return $prompt
    }

    set input_value [call guardrails_common_lib::json_field $object input string]
    if {$input_value ne ""} {
        return $input_value
    }

    if {[catch {JSON::object type $object messages} messages_type] == 0 && $messages_type eq "array"} {
        set messages [JSON::object get $object messages array]
        set size [JSON::array size $messages]
        if {$size > 0} {
            set message [JSON::array get $messages [expr {$size - 1}] object]
            set content [call guardrails_common_lib::json_field $message content string]
            if {$content ne ""} {
                return $content
            }
        }
    }

    return ""
}

proc extract_response_text {json_text} {
    set cache [call guardrails_common_lib::require_json_cache $json_text]
    if {$cache eq ""} {
        return ""
    }

    set root [JSON::root $cache]
    set object [JSON::get $root object]

    if {[catch {JSON::object type $object message} message_type] == 0 && $message_type eq "object"} {
        set message [JSON::object get $object message object]
        set direct [call guardrails_common_lib::json_field $message content string]
        if {$direct ne ""} {
            return $direct
        }
    }

    if {[catch {JSON::object type $object choices} choices_type] == 0 && $choices_type eq "array"} {
        set choices [JSON::object get $object choices array]
        set size [JSON::array size $choices]
        if {$size > 0} {
            set choice [JSON::array get $choices [expr {$size - 1}] object]
            if {[catch {JSON::object type $choice message} message_type] == 0 && $message_type eq "object"} {
                set message [JSON::object get $choice message object]
                set content [call guardrails_common_lib::json_field $message content string]
                if {$content ne ""} {
                    return $content
                }
            }
            if {[catch {JSON::object type $choice delta} delta_type] == 0 && $delta_type eq "object"} {
                set delta [JSON::object get $choice delta object]
                set stream_content [call guardrails_common_lib::json_field $delta content string]
                if {$stream_content ne ""} {
                    return $stream_content
                }
            }
        }
    }

    return ""
}
