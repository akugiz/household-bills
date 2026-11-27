# Household Bills for Home Assistant

## Install with HACS

1. Open HACS → ⋮ → Custom repositories. Enter code repository URL `https://github.com/akugiz/household-bills`, choose **Integration**, and click **Add**.
2. Find **Household Bills** in HACS and select **Download**. Restart Home Assistant.
3. Open **Settings → Devices & services → Add integration**, search for **Household Bills**, and complete setup.
4. Refresh the browser. Edit the dashboard, choose **Add card**, search for **Household Bills**, and save. You can also use a Manual card:

   ```yaml
   type: custom:household-bills-card
   ```

The integration loads its bundled dashboard card. If upgrading a manual installation, remove the old dashboard resource `/local/household-bills.js` and hard-refresh the browser after restart. Existing YAML setup and saved ledger data are supported.

## Manual install

Copy `custom_components/household_bills` into your Home Assistant `/config/custom_components/` directory, restart, and follow steps 3 and 4 above.

## Using the ledger
Use an administrator account to view or change the bills. The ledger starts empty. All dashboard instances use the same ledger stored on your Home Assistant server. Use Refresh to see changes from another device. On a save conflict, cancel, refresh and reopen the entry.

The initial shares are Payer 1 1, Payer 2 2, Payer 3 2. Open **Household settings**, enter the number of residents, and name the payers. For five residents and four payers, enter 2 for the payer covering a partner and 1 for each of the other three. The counts must add up to five. Choose **Add bill or credit**, select the bill type, and enter an amount to see each payer’s share before saving. Each entry saves its own shares so changing the defaults leaves old months intact. A payer with zero shares on an entry owes nothing for it. For a personal €8 printer expense, enter Printers, 8, Bill, then give Payer 3 one share and the others zero. For bottle deposits, use Re-turn balance → Add refund. Record spending with its date and an optional note. Each month and year shows the opening balance, deposits, spending, and closing balance. Existing bill credits stay in bill totals. Enter any unspent opening balance once as a dated refund. To add a comment, use the entry's Comment field.

Month shows expenses less credits, each payer's amount, categories and individual entries. Select an entry to edit or delete it. Year sums entries for the selected year and lets you open a month. All amounts use euro cents. If division leaves a cent over, it goes to the largest fractional remainder, with ties settled in payer order. A bill total of €100 split 1/2/2 allocates €20/€40/€40. Personal extras are included in the displayed total.

For metered printer electricity, enter the full Electricity bill, enter the included 3D printer cost and choose its payer. Keep the household shares on this entry. Only the remainder is shared. If you already entered the same usage as a separate Printers bill, remove that duplicate after checking the combined entry.
