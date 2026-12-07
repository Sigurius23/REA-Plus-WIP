/* Independent layout model derived from the cited Linux field/type declarations.
 * No headers, linker, target execution, product parser or upstream code is used. */
#if defined(UID16)
typedef unsigned short Id;
#else
typedef unsigned int Id;
#endif
struct ProcessInfoLayout {
  unsigned char status[4];
  unsigned long flags;
  Id uid;
  Id gid;
  int process_ids[4];
  char filename[16];
  char arguments[80];
};
struct ProcessInfoLayout control;
