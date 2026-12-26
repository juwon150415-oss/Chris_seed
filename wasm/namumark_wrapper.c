#include <stddef.h>
#include "namumark.h"

/* Small ABI for browser JavaScript. Returned HTML is freed with seed_free(). */
__attribute__((used))
char *seed_render(const char *input, size_t input_size) {
  namumark_buffer output = {0};
  if (namumark_render_html(input, input_size, &output) != NAMUMARK_OK) {
    return NULL;
  }
  return output.data;
}

__attribute__((used))
void seed_free(char *data) {
  if (data == NULL) return;
  namumark_buffer output = {data, 0};
  namumark_buffer_free(&output);
}
