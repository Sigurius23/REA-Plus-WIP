#include "native-type-definitions.h"
/* Emit DWARF for independent layout controls. Never execute this fixture. */
struct rea_record rea_record_value;
union rea_payload rea_payload_value;
struct rea_callbacks rea_callbacks_value;
struct rea_wire rea_wire_value;
struct rea_bits rea_bits_value;
enum rea_mode rea_mode_value;
int rea_types_entry(int value) { return value + 1; }
