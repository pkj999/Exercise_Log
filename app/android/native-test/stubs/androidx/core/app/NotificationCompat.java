package androidx.core.app;
public class NotificationCompat { public static final String CATEGORY_ALARM="alarm", CATEGORY_STOPWATCH="stopwatch"; public static final int PRIORITY_HIGH=1, VISIBILITY_PUBLIC=1;
 public static class Builder { public Builder(android.content.Context c, String ch){}
  public Builder setSmallIcon(int x){return this;}
  public Builder setColor(int x){return this;}
  public Builder setContentTitle(CharSequence x){return this;}
  public Builder setContentText(CharSequence x){return this;}
  public Builder setOngoing(boolean x){return this;}
  public Builder setSilent(boolean x){return this;}
  public Builder setOnlyAlertOnce(boolean x){return this;}
  public Builder setShowWhen(boolean x){return this;}
  public Builder setWhen(long x){return this;}
  public Builder setUsesChronometer(boolean x){return this;}
  public Builder setChronometerCountDown(boolean x){return this;}
  public Builder setTimeoutAfter(long x){return this;}
  public Builder setCategory(String x){return this;}
  public Builder setVisibility(int x){return this;}
  public Builder setPriority(int x){return this;}
  public Builder setAutoCancel(boolean x){return this;}
  public Builder addExtras(android.os.Bundle x){return this;}
  public Builder setContentIntent(android.app.PendingIntent x){return this;}
  public Builder addAction(int i, CharSequence t, android.app.PendingIntent p){return this;}
  public android.app.Notification build(){return null;} } }
