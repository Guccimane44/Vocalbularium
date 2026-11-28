# Step 8: Verify end to end (German)

Scope agreed in the [master plan](README.md). The full plan is written when this step starts.

Run the gate with step 4's generation. Compare quality, cost per card and time against [step 5](05-measure.md)'s numbers. Drive a real capture in the browser for a card routed each way: one whose lookups found entries (Haiku), and one whose lookups found none (Argon). Check that each routes, renders its credit links, hides a foreign card's empty headings, and retries correctly, a failed lookup included.

**Check:** quality at or above step 5's, and cost per card no higher than step 5 measured.
