/* a control fixture: each marked line must be reported */
static const char *const BINDS[] = { "pad:east, key:escape" }; /* FLAG */
static const char *hint(void) { return "Space to jump, Esc to go back"; } /* FLAG */
static const char *hint2(void) { return "{key:space} jump"; } /* FLAG */
static const char *fine(void) { return "{jump} hop a gap"; }
