/* The 2D layer: the racing HUD (time, herring count with the original icon,
 * the speed and jump-charge gauges, lives) and
 * the text helpers the menus draw with. */
#include "game.h"

#include <math.h>
#include <stdio.h>

#include "cartwheel/prompt.h"
#include "cartwheel/render2d.h"

static cw_font font_big, font_small;
static cw_texture tex_herring, tex_life;

void hud_init(void) {
  font_big = cw_font_load("fonts/TitanOne-Regular.ttf", NULL);
  font_small = cw_font_load("fonts/Fredoka-SemiBold.ttf", NULL);
  tex_herring = cw_texture_load("textures/herring-icon.png", NULL); /* the original icon redrawn (tools/make-signs.mjs) */
  tex_life = cw_texture_load("original/textures/tuxlife.png", NULL);
}

cw_font hud_font(void) { return font_small; }
void hud_begin(void) { cw_r2d_begin(&(cw_r2d_pass_desc){ 0 }); }
void hud_end(void) { cw_r2d_end(); }
/* every HUD text carries a soft drop shadow (the style's own, so the player's Text background setting leaves it
 * be): it stays readable on white snow. The shadow's offset grows with the player's text scale. */
static cw_text_style shadowed_style(float size, cw_color c, float wrap, cw_text_align align) {
  float d = size > 24 ? 2.5f : 1.5f;
  return (cw_text_style){ .size = size, .color = c, .wrap_width = wrap, .align = align,
                          .shadow_color = { 0, 0.02f, 0.06f, 0.55f * c.a }, .shadow_offset = { d, d } };
}
static void text_shadowed(cw_font f, const char *s, float x, float y, float size, cw_color c, int align) {
  cw_text_style st = shadowed_style(size, c, 0, CW_ALIGN_LEFT);
  if (align) { cw_text_metrics m = cw_font_measure(f, s, &st); x -= align == 1 ? m.width / 2 : m.width; }
  cw_r2d_text(f, s, (cw_vec2){ x, y }, &st);
}
void hud_text(const char *s, float x, float y, float size, cw_color c, int align) { text_shadowed(font_small, s, x, y, size, c, align); }
void hud_title(const char *s, float x, float y, float size, cw_color c, int align) { text_shadowed(font_big, s, x, y, size, c, align); }
float hud_text_box(bool big, const char *s, float x, float y, float w, float size, cw_color c, int align) {
  cw_text_style st = shadowed_style(size, c, w, align == 1 ? CW_ALIGN_CENTER : align == 2 ? CW_ALIGN_RIGHT : CW_ALIGN_LEFT);
  return cw_r2d_text(big ? font_big : font_small, s, (cw_vec2){ x, y }, &st).height;
}
cw_text_metrics hud_measure(bool big, const char *s, float size, float w) {
  cw_text_style st = shadowed_style(size, (cw_color){ 1, 1, 1, 1 }, w, CW_ALIGN_LEFT);
  return cw_font_measure(big ? font_big : font_small, s, &st);
}
float hud_drawn(bool big, float size) { return cw_text_drawn_size(big ? font_big : font_small, size); }
/* text with button prompts in it (cartwheel/prompt.h markup: "{menu_accept} race"), drawn for the player's device */
cw_vec2 hud_prompt(const char *s, float x, float y, float size, cw_color c, int align) {
  return cw_prompt_text(font_small, s, 0, (cw_vec2){ x, y }, size, c, align == 1 ? CW_ALIGN_CENTER : align == 2 ? CW_ALIGN_RIGHT : CW_ALIGN_LEFT);
}
cw_vec2 hud_prompt_size(const char *s, float size) { return cw_prompt_text_size(font_small, s, 0, size); }
static void panel(float x, float y, float w, float h, float alpha);
/* a translucent dark panel with rounded corners (the HUD's cards, the menus) */
void hud_panel(float x, float y, float w, float h, float alpha) { panel(x, y, w, h, alpha); }
static void panel(float x, float y, float w, float h, float alpha) {
  const float r = 14;
  cw_color c = { 0.02f, 0.05f, 0.1f, alpha };
  cw_r2d_rect((cw_rect){ x + r, y, w - 2 * r, h }, c);
  cw_r2d_rect((cw_rect){ x, y + r, r, h - 2 * r }, c);
  cw_r2d_rect((cw_rect){ x + w - r, y + r, r, h - 2 * r }, c);
  for (int k = 0; k < 4; k++) {
    float cx = k & 1 ? x + w - r : x + r, cy = k & 2 ? y + h - r : y + r;
    cw_vec2 q[10];
    q[0] = (cw_vec2){ cx, cy };
    for (int i = 0; i < 9; i++) {
      float a = ((k == 0 ? 180 : k == 1 ? 270 : k == 2 ? 90 : 0) + 90.0f * i / 8) * 0.017453292f;
      q[i + 1] = (cw_vec2){ cx + cosf(a) * r, cy + sinf(a) * r };
    }
    cw_r2d_polygon(q, 10, c);
  }
}
static void disc(float cx, float cy, float r, cw_color c) {
  cw_vec2 q[48];
  for (int i = 0; i < 48; i++) { float a = 6.2831853f * i / 48; q[i] = (cw_vec2){ cx + cosf(a) * r, cy + sinf(a) * r }; }
  cw_r2d_polygon(q, 48, c);
}
void hud_box(float x, float y, float w, float h, cw_color c) { cw_r2d_rect((cw_rect){ x, y, w, h }, c); }
void hud_image(const char *asset, float x, float y, float w, float h) {
  cw_texture t = cw_texture_load(asset, NULL);
  cw_r2d_sprite(&(cw_sprite){ .texture = t, .pos = { x, y }, .size = { w, h } });
}

static void arc_stroke(float cx, float cy, float r, float w, float a0, float a1, cw_color c) {
  int segs = (int)(fabsf(a1 - a0) / 4) + 2;
  for (int i = 0; i < segs; i++) {
    float a = TR_DEG(a0 + (a1 - a0) * (float)i / (float)segs), b = TR_DEG(a0 + (a1 - a0) * (float)(i + 1) / (float)segs);
    float ri = r - w / 2, ro = r + w / 2;
    cw_vec2 q[4] = { { cx + cosf(a) * ri, cy - sinf(a) * ri }, { cx + cosf(a) * ro, cy - sinf(a) * ro },
                     { cx + cosf(b) * ro, cy - sinf(b) * ro }, { cx + cosf(b) * ri, cy - sinf(b) * ri } };
    cw_r2d_polygon(q, 4, c);
  }
}
/* The first half of the speed sweep covers 0-60 km/h. The last two
 * quarters cover 60-100 and 100-160, matching the original thresholds.
 * The short lower arc tracks jump charge independently of speed. */
static void gauge(const tux_phys *p, float right, float bottom) {
  float kmh = p->speed * 3.6f;
  float frac = kmh <= 60 ? kmh / 120 : kmh <= 100 ? .5f + (kmh - 60) / 160 : .75f + fminf(1, (kmh - 100) / 60) * .25f;
  float charge = fmaxf(0, fminf(1, p->jump_amt));
  const cw_color mint = { .22f, .96f, .78f, 1 }, yellow = { 1, .88f, .22f, 1 }, red = { 1, .32f, .22f, 1 };
  const cw_color white = { .95f, .99f, 1, 1 }, steel = { .31f, .47f, .59f, .78f };
  char buf[16];
  snprintf(buf, sizeof buf, "%.0f", kmh);
  cw_text_metrics speed = hud_measure(true, "888", 36, 0), unit = hud_measure(false, "km/h", 17, 0);
  float h = speed.height * .86f + unit.height;
  /* The unit can get wider than the number at 200% text scale. Keep
   * its bottom corners inside the ticks, even as the speed changes. */
  float r = fmaxf(82, fmaxf(speed.width * .56f, .5f * hypotf(unit.width, h)) + 29);
  float cx = right - r, cy = bottom - r;
  disc(cx, cy, r, (cw_color){ .014f, .05f, .105f, .81f });
  arc_stroke(cx, cy, r - 2, 1.6f, 0, 360, steel);
  for (int i = 0; i < 24; i++) {
    float a = 222 - i * 11, fill = fminf(1, frac * 24 - i);
    cw_color c = i < 12 ? mint : i < 18 ? yellow : red;
    if (fill < 1) arc_stroke(cx, cy, r - 15, 12, a, a - 9.5f, steel);
    if (fill > 0) arc_stroke(cx, cy, r - 15, 12, a, a - 9.5f * fill, c);
  }
  for (int i = 0; i <= 4; i++)
    arc_stroke(cx, cy, r - 25, 5, 222 - i * 66, 220 - i * 66, white);
  arc_stroke(cx, cy, r - 15, 7, 232, 308, steel);
  if (charge > 0)
    arc_stroke(cx, cy, r - 15, 7, 232, 232 + 76 * charge, (cw_color){ .28f, .79f, 1, 1 });
  hud_title(buf, cx, cy - h * .5f, 36, white, 1);
  hud_text("km/h", cx, cy - h * .5f + speed.height * .86f, 17, (cw_color){ .73f, .88f, .97f, 1 }, 1);
}

static float hud_top;
static int chain_n;
static float chain_age;
void hud_chain(int chain, float age) { chain_n = chain, chain_age = age; }
float hud_top_bottom(void) { return hud_top; }
void hud_draw(const tux_phys *p, float race_time, int herring, int lives, int herring_need, float time_limit) {
  hud_begin();
  cw_vec2 size = cw_r2d_canvas_size();
  char buf[64];
  int minutes = (int)(race_time / 60), seconds = (int)race_time % 60, hundredths = (int)(race_time * 100) % 100;
  cw_color yellow = { 1, 0.9f, 0.2f, 1 };
  /* the cards size themselves from their measured text: they grow with the player's text scale */
  snprintf(buf, sizeof buf, "%02d:%02d:%02d", minutes, seconds, hundredths);
  float lh = hud_measure(false, "TIME", 17, 0).height, th = hud_measure(true, buf, 34, 0).height;
  float tw = fmaxf(236, hud_measure(true, "00:00:00", 34, 0).width + 32);
  if (time_limit > 0) tw = fmaxf(tw, hud_measure(false, "TIME  (limit 0:00)", 17, 0).width + 32);
  float time_h = fmaxf(70, 14 + lh * 0.85f + th * 0.9f + 6 - 10);
  panel(12, 10, tw, time_h, 0.72f);
  hud_top = 10 + time_h;
  /* in the Cup the time card names the limit to finish inside (it turns orange once the clock passes it) */
  char tl[40] = "TIME";
  if (time_limit > 0) snprintf(tl, sizeof tl, "TIME  (limit %d:%02d)", (int)(time_limit / 60), (int)time_limit % 60);
  hud_text(tl, 28, 14, 17, time_limit > 0 && race_time > time_limit ? (cw_color){ 1, 0.55f, 0.2f, 1 } : (cw_color){ 1, 1, 1, 0.8f }, 0);
  hud_title(buf, 28, 14 + lh * 0.85f, 34, yellow, 0);
  /* in the Cup the herring card counts toward the herring needed (green once there) */
  if (herring_need > 0) snprintf(buf, sizeof buf, "%d/%d", herring, herring_need);
  else snprintf(buf, sizeof buf, "%03d", herring);
  cw_text_metrics hm = hud_measure(true, buf, 34, 0);
  float k = hud_drawn(true, 34) / 34, iw = 48 * k, ih = 30 * k;
  float hw = fmaxf(168, 12 + iw + 12 + hm.width + 14), hh = fmaxf(50, fmaxf(ih + 20, hm.height * 0.9f + 8));
  panel(size.x - 12 - hw, 10, hw, hh, 0.72f);
  hud_top = fmaxf(hud_top, 10 + hh);
  cw_r2d_sprite(&(cw_sprite){ .texture = tex_herring, .pos = { size.x - 12 - hw + 12, 10 + (hh - ih) * 0.5f }, .size = { iw, ih } });
  hud_title(buf, size.x - 12 - hw + 24 + iw, 10 + (hh - hm.height * 0.9f) * 0.5f, 34, herring_need > 0 && herring >= herring_need ? (cw_color){ 0.45f, 1, 0.45f, 1 } : yellow, 0);
  if (chain_n >= 2) { /* a chain of herring: "chain x3" beside the count, fading as the window to catch the next one closes */
    char cb[16];
    snprintf(cb, sizeof cb, "chain x%d", chain_n);
    float a = fmaxf(0, fminf(1, 1 - (chain_age - 1.5f) / 1.0f));
    float ch = hud_measure(true, cb, 24, 0).height; /* beside the herring card, on its left */
    hud_title(cb, size.x - 12 - hw - 12, 10 + (hh - ch * 0.9f) * 0.5f, 24, (cw_color){ 1, 0.8f, 0.25f, a }, 2);
  }
  if (lives > 0) {
    float ly = 10 + hh + 6;
    hud_top = fmaxf(hud_top, ly + 38);
    /* tuxlife is a two-frame atlas. Only its upper tile is a live racer. */
    float width = 30 * (float)lives + 12, left = size.x - 12 - width;
    panel(left, ly, width, 38, 0.72f);
    for (int i = 0; i < lives; i++) cw_r2d_sprite(&(cw_sprite){
      .texture = tex_life, .src = { 0, 0, 32, 32 },
      .pos = { left + 8 + 30 * (float)i, ly + 6 }, .size = { 26, 26 } });
  }
  gauge(p, size.x - 18, size.y - 18);
  hud_end();
}
