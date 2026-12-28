/* Development only, for tools/mpxj-check.js. Reads each schedule with MPXJ and
   prints one tab-separated row per activity: what the file stored, then what
   MPXJ's own scheduler calculates. Run with: java -cp 'lib/*' Dump.java FILE... */
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import org.mpxj.*;
import org.mpxj.cpm.*;
import org.mpxj.reader.UniversalProjectReader;

public class Dump {
  static String text(Object value) { return value == null ? "" : value.toString().replaceAll("[\\t\\r\\n]", " "); }

  static String slack(Task task) {
    Duration d = task.getTotalSlack();
    if (d == null) return "";
    double perDay = task.getEffectiveCalendar().getMinutesPerDay() / 60.0;
    if (d.getUnits() == TimeUnit.HOURS) return String.valueOf(d.getDuration() / perDay);
    if (d.getUnits() == TimeUnit.DAYS) return String.valueOf(d.getDuration());
    if (d.getUnits() == TimeUnit.MINUTES) return String.valueOf(d.getDuration() / 60.0 / perDay);
    return "";
  }

  static Duration none(Task task) { return Duration.getInstance(0, TimeUnit.HOURS); }

  public static void main(String[] args) throws Exception {
    for (int f = 0; f < args.length; f++) {
      for (ProjectFile file : new UniversalProjectReader().readAll(args[f])) {
        String name = text(file.getProjectProperties().getName());
        /* MPXJ stops on an assignment with no quantity, such as a cost-only one.
           It has no work to schedule, so it is left out. */
        for (ResourceAssignment a : new ArrayList<>(file.getResourceAssignments())) if (a.getWork() == null) a.remove();
        Map<Integer, String> stored = new HashMap<>();
        for (Task t : file.getTasks()) stored.put(t.getUniqueID(), text(t.getEarlyStart()) + "\t" + text(t.getEarlyFinish()) + "\t" + slack(t));

        boolean microsoft = args[f].toLowerCase().endsWith(".xml") && !"P6".equalsIgnoreCase(text(file.getProjectProperties().getFileApplication())) && !text(file.getProjectProperties().getFileType()).contains("PMXML");
        /* Its scheduler stops on an unstarted task with no actual duration. */
        if (microsoft) for (Task t : file.getTasks()) if (t.getActualStart() == null) {
          if (t.getActualDuration() == null) t.setActualDuration(none(t));
          if (t.getRemainingDuration() == null) t.setRemainingDuration(t.getDuration() == null ? none(t) : t.getDuration());
        }
        LocalDateTime from = file.getProjectProperties().getStartDate();
        try {
          (microsoft ? new MicrosoftScheduler() : new PrimaveraScheduler()).schedule(file, from);
        } catch (Exception error) {
          System.out.println("ERROR\t" + f + "\t" + name + "\t" + text(error.getMessage()));
          continue;
        }
        for (Task t : file.getTasks()) {
          if (t.getSummary() || t.getNull() || t.getExternalTask() || t.getUniqueID() == 0) continue;
          System.out.println(String.join("\t", "ROW", String.valueOf(f), name, text(t.getActivityID()), text(t.getUniqueID()),
              stored.get(t.getUniqueID()), text(t.getEarlyStart()), text(t.getEarlyFinish()), slack(t)));
        }
      }
    }
  }
}
