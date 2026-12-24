# price-mirror

Publishes poe.ninja PoE2 exchange prices as static files once an hour. Push the contents of this folder
as the root of its own public repository; the rest of the overlay does not need to be published.

- Data: branch `data`, one folder per league with `meta.json` (time of each category) and `<Type>.json`.
- Run the workflow once by hand (Actions, prices, Run workflow) to create the branch.
- In the overlay's `settings.json` set
  `"price_mirror": "https://raw.githubusercontent.com/<owner>/<repo>/data"`.
- If the mirror is missing or older than two hours, the overlay asks poe.ninja directly.

GitHub may delay scheduled runs and disables them in a public repository after 60 days without activity.
Data comes from [poe.ninja](https://poe.ninja).
