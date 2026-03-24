proc replace_range {text start end replacement} {
    set prefix ""
    if {$start > 0} {
        set prefix [string range $text 0 [expr {$start - 1}]]
    }
    set suffix [string range $text $end end]
    return "${prefix}${replacement}${suffix}"
}

proc redact_matches {text match_pairs} {
    set output $text
    set sorted_pairs [lsort -decreasing -integer -index 0 $match_pairs]
    foreach pair $sorted_pairs {
        set start [lindex $pair 0]
        set end [lindex $pair 1]
        if {$start < 0 || $end <= $start} {
            continue
        }
        set output [call guardrails_redaction_lib::replace_range $output $start $end "<redacted>"]
    }
    return $output
}
