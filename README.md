# Household Bills for Home Assistant
## Install
1. Copy the included custom_components/household_bills folder into /config/custom_components/ and www/household-bills.js into /config/www/. Merge the folders when copying.
2. Add a top-level line to /config/configuration.yaml
   ```yaml
   household_bills:
   ```
3. Restart Home Assistant. As an administrator, register /local/household-bills.js as a JavaScript module under Settings → Dashboards → Resources (enable Advanced Mode in your profile if needed). For YAML dashboards, register the same URL as a module in your dashboard resources configuration.
4. Edit your dashboard, add a Manual card, and enter
   ```yaml
   type: custom:household-bills-card
   ```

## Using the ledger
Use an administrator account to view or change the bills. The ledger starts empty. All dashboard instances use the same ledger stored on your Home Assistant server. Use Refresh to see changes from another device. On a save conflict, cancel, refresh and reopen the entry.

The initial shares are Payer 1 1, Payer 2 2, Payer 3 2. Open Payer shares to change defaults. Each entry saves its own shares so changing the defaults leaves old months intact. A payer with zero shares on an entry owes nothing for it. For a personal €8 printer expense, enter Printers, 8, Bill, then give Payer 3 one share and the others zero. Choose Credit for Re-turn and enter the positive amount returned. To add a comment, use the entry's Comment field.

Month shows expenses less credits, each payer's amount, categories and individual entries. Select an entry to edit or delete it. Year sums entries for the selected year and lets you open a month. All amounts use euro cents. If division leaves a cent over, it goes to the largest fractional remainder, with ties settled in payer order. A bill total of €100 split 1/2/2 allocates €20/€40/€40. Personal extras are included in the displayed total.
