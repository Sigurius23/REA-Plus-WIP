enum rea_mode { REA_OFF = -1, REA_IDLE = 0, REA_READY = 7 };
typedef unsigned long long rea_id;
struct rea_record {
    char kind;
    int count;
    rea_id id;
    char label[5];
    struct rea_record *next;
};
union rea_payload { rea_id id; unsigned char bytes[8]; };
typedef int (*rea_callback)(const char *name, int flags, ...);
struct rea_callbacks { rea_callback call; int (*done)(int value); };
#pragma pack(push, 1)
struct rea_wire { unsigned char tag; unsigned int count; };
#pragma pack(pop)
struct rea_bits { unsigned int low:3; unsigned int high:5; };
