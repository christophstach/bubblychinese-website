-- Entries go only with a student who is being deleted. The deletion suspends them first.
DROP TRIGGER credit_entries_stay;--> statement-breakpoint
CREATE TRIGGER credit_entries_stay BEFORE DELETE ON credit_entries
WHEN NOT EXISTS (SELECT 1 FROM packages p JOIN students s ON s.id=p.student_id
  WHERE p.id=OLD.package_id AND s.status='suspended')
BEGIN
 SELECT RAISE(ABORT, 'immutable credit entry');
END;
