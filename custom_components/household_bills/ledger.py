"""Store euro amounts in cents and allocate leftover cents deterministically."""
from datetime import date

DEFAULT = {"version": 0, "weights": {"Payer 1": 1, "Payer 2": 2, "Payer 3": 2}, "bills": {}}


def weights(value):
    if not isinstance(value, dict) or not 1 <= len(value) <= 50:
        raise ValueError("Choose at least one payer.")
    for name, share in value.items():
        if not isinstance(name, str) or not name.strip() or len(name) > 80:
            raise ValueError("Enter a payer name (up to 80 characters).")
        if type(share) is not int or not 1 <= share <= 1000:
            raise ValueError("Shares must be whole numbers from 1 to 1000.")
    return value.copy()


def allocation(cents, shares):
    total = sum(shares.values())
    portions = {n: abs(cents) * w // total for n, w in shares.items()}
    order = sorted(shares, key=lambda n: -(abs(cents) * shares[n] % total))
    for name in order[:abs(cents) - sum(portions.values())]:
        portions[name] += 1
    return {n: v if cents > 0 else -v for n, v in portions.items()}


def bill(fields):
    day = date.fromisoformat(fields["date"]).isoformat()
    cents = fields["cents"]
    if type(cents) is not int or not 0 < abs(cents) <= 10000000000:
        raise ValueError("Enter a nonzero euro amount.")
    category, note = fields["category"], fields["note"]
    if not isinstance(category, str) or not category.strip() or len(category) > 80:
        raise ValueError("Enter a category (up to 80 characters).")
    if not isinstance(note, str) or len(note) > 2000:
        raise ValueError("Keep the comment under 2001 characters.")
    name = fields.get("name", "")
    if not isinstance(name, str) or len(name) > 80:
        raise ValueError("Keep the bill name to 80 characters or fewer.")
    split = weights(fields["weights"])
    printer = fields.get("printer_cents", 0)
    if type(printer) is not int or printer < 0 or printer > max(0, cents):
        raise ValueError("Printer cost must be between zero and the electricity bill total.")
    amounts = allocation(cents - printer, split)
    extra = {}
    if printer:
        payer = fields.get("printer_payer")
        if category.strip() != "Electricity" or not isinstance(payer, str) or not payer.strip() or len(payer) > 80:
            raise ValueError("Choose a printer payer for this electricity bill.")
        amounts[payer] = amounts.get(payer, 0) + printer
        extra = {"printer_cents": printer, "printer_payer": payer}
    return dict(date=day, name=name.strip(), cents=cents, category=category.strip(), note=note,
                weights=split, amounts=amounts, **extra)


def update_wallet(transactions, key, fields):
    """Validate the resulting end-of-day balances before accepting the edit."""
    updated = transactions.copy()
    if fields is None:
        del updated[key]
    else:
        day = date.fromisoformat(fields["date"]).isoformat()
        cents, note = fields["cents"], fields["note"]
        if type(cents) is not int or not 0 < abs(cents) <= 10000000000:
            raise ValueError("Enter a nonzero amount.")
        if not isinstance(note, str) or len(note) > 2000:
            raise ValueError("Keep the comment under 2001 characters.")
        updated[key] = dict(date=day, cents=cents, note=note)
    daily = {}
    for tx in updated.values():
        day = tx["date"]
        daily[day] = daily.get(day, 0) + tx["cents"]
    balance = 0
    for day in sorted(daily):
        balance += daily[day]
        if balance < 0:
            raise ValueError(f"Insufficient Re-turn balance on {day}.")
    return updated


def category_labels(value):
    """Validate display names while retaining stable category keys on bills."""
    if not isinstance(value, dict) or not value:
        raise ValueError("Add at least one bill type.")
    labels = {}
    used = set()
    for key, label in value.items():
        if not isinstance(key, str) or not 1 <= len(key) <= 80:
            raise ValueError("Invalid bill type.")
        if not isinstance(label, str) or not 1 <= len(label.strip()) <= 80:
            raise ValueError("Enter a bill type name (up to 80 characters).")
        label = label.strip()
        if label.casefold() in used:
            raise ValueError("Give each bill type a different name.")
        used.add(label.casefold())
        labels[key] = label
    return labels
