/* cspell:ignore drcontext drmgr drreg drx instrlist inscount sysnum */
/*
 * Minimal DynamoRIO client for Mermaid v13 bench instruction counting (#1511, D856).
 * Counts executed user-space instructions into a 64-bit counter and emits
 * `__MERMAID_INSN__=<count>\n` on stderr whenever the guest writes the marker string.
 */
#include "dr_api.h"
#include "drmgr.h"
#include "drreg.h"
#include "drx.h"
#include <string.h>
#include <sys/syscall.h>

static uint64 global_count = 0;
static const char MARKER[] = "__MERMAID_INSN__\n";

static dr_emit_flags_t
event_bb_analysis(void *drcontext, void *tag, instrlist_t *bb,
                  bool for_trace, bool translating, void **user_data) {
    (void)drcontext;
    (void)tag;
    (void)for_trace;
    (void)translating;
    uint num_instrs = 0;
    for (instr_t *i = instrlist_first_app(bb); i != NULL; i = instr_get_next_app(i))
        num_instrs++;
    *user_data = (void *)(ptr_uint_t)num_instrs;
    return DR_EMIT_DEFAULT;
}

static dr_emit_flags_t
event_app_instruction(void *drcontext, void *tag, instrlist_t *bb, instr_t *inst,
                      bool for_trace, bool translating, void *user_data) {
    (void)tag;
    (void)for_trace;
    (void)translating;
    if (!drmgr_is_first_instr(drcontext, inst))
        return DR_EMIT_DEFAULT;
    uint num_instrs = (uint)(ptr_uint_t)user_data;
    /* Guest runs under `node --single-threaded`, so an unlocked 64-bit add avoids a LOCK barrier per BB. */
    if (!drx_insert_counter_update(drcontext, bb, inst, SPILL_SLOT_MAX + 1,
                                   &global_count, (int)num_instrs,
                                   DRX_COUNTER_64BIT)) {
        dr_fprintf(STDERR, "ERROR: drx_insert_counter_update failed\n");
    }
    return DR_EMIT_DEFAULT;
}

static bool
event_filter_syscall(void *drcontext, int sysnum) {
    (void)drcontext;
    return sysnum == SYS_write;
}

static bool
event_pre_syscall(void *drcontext, int sysnum) {
    if (sysnum == SYS_write) {
        size_t len = (size_t)dr_syscall_get_param(drcontext, 2);
        if (len == sizeof(MARKER) - 1) {
            char buf[sizeof(MARKER)];
            size_t got = 0;
            if (dr_safe_read((void *)dr_syscall_get_param(drcontext, 1),
                             sizeof(MARKER) - 1, buf, &got) &&
                got == sizeof(MARKER) - 1 &&
                memcmp(buf, MARKER, sizeof(MARKER) - 1) == 0) {
                dr_fprintf(STDERR, "__MERMAID_INSN__=%llu\n",
                           (unsigned long long)global_count);
            }
        }
    }
    return true;
}

static void
event_exit(void) {
    drx_exit();
    drreg_exit();
    drmgr_exit();
}

DR_EXPORT void
dr_client_main(client_id_t id, int argc, const char *argv[]) {
    (void)id;
    (void)argc;
    (void)argv;
    drreg_options_t ops = { sizeof(ops), 1, false };
    drmgr_init();
    drreg_init(&ops);
    drx_init();
    drmgr_register_exit_event(event_exit);
    drmgr_register_filter_syscall_event(event_filter_syscall);
    drmgr_register_pre_syscall_event(event_pre_syscall);
    drmgr_register_bb_instrumentation_event(event_bb_analysis, event_app_instruction, NULL);
}
