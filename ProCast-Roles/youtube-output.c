// Fixed YouTube primary and backup hosts. The stream key arrives once on descriptor 3, never via argv.
#include <libavformat/avio.h>
#include <libavformat/avformat.h>
#include <libavutil/log.h>
#include <stdio.h>
#include <unistd.h>
#include <string.h>
#include <errno.h>
#include <signal.h>
int main(int argc, char **argv) {
  signal(SIGPIPE,SIG_IGN);
  av_log_set_level(AV_LOG_QUIET);
  avformat_network_init();
  AVIOContext *out=NULL;
  char address[256]="rtmps://a.rtmps.youtube.com:443/live2/";
  int dry=argc==2 && !strcmp(argv[1],"--offline-test");
  int backup=argc==2 && !strcmp(argv[1],"--backup");
  if(argc!=1 && !backup && !dry)return 11;
  if(backup)strcpy(address,"rtmps://b.rtmps.youtube.com:443/live2/");
  if(dry)strcpy(address,"pipe:1");
  else {
    char key[132]={0};
    FILE *fd=fdopen(3,"r");
    if(!fd||!fgets(key,sizeof key,fd))return 11;
    fclose(fd);
    key[strcspn(key,"\r\n")]=0;
    if(strlen(key)<12||strlen(key)>128||strspn(key,"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_")!=strlen(key))return 11;
    strcat(address,key);
    memset(key,0,sizeof key);
  }
  AVDictionary *options=NULL;
  av_dict_set(&options,"rw_timeout","12000000",0);
  av_dict_set(&options,"tls_verify","1",0);
  if(backup){
    av_dict_set(&options,"rtmp_app","live2?backup=1",0);
    av_dict_set(&options,"rtmp_tcurl","rtmps://b.rtmps.youtube.com:443/live2?backup=1",0);
  }
  int status=avio_open2(&out,address,AVIO_FLAG_WRITE,NULL,&options);
  av_dict_free(&options);
  memset(address,0,sizeof address);
  if(status<0)return 12;
  unsigned char buf[32768];
  int active=0;
  for(;;){
    ssize_t count=read(0,buf,sizeof buf);
    if(count<0 && errno==EINTR) continue;
    if(count<0)return 13;
    if(!count)break;
    avio_write(out,buf,(int)count);
    avio_flush(out);
    if(out->error<0)return 14;
    if(!active){fprintf(stderr,"sending\n");active=1;}
  }
  return avio_closep(&out)<0?15:0;
}
