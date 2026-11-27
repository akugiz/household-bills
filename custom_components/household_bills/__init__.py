"""Local household bills ledger."""
import asyncio
import copy
from pathlib import Path
from uuid import UUID

import voluptuous as vol
from homeassistant.components import frontend, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.storage import Store

from .ledger import DEFAULT, bill, category_labels, update_wallet, weights

DOMAIN = "household_bills"
CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)


async def async_setup(hass, config):
    url = "/household_bills/household-bills.js"
    card = Path(__file__).parent / "www" / "household-bills.js"
    await hass.http.async_register_static_paths([StaticPathConfig(url, str(card), False)])
    frontend.add_extra_js_url(hass, url + "?v=0.4.4")
    store = Store(hass, 1, DOMAIN)
    state = await store.async_load() or copy.deepcopy(DEFAULT)
    lock = asyncio.Lock()

    @websocket_api.websocket_command({vol.Required("type"): DOMAIN + "/get"})
    @websocket_api.require_admin
    def get_state(hass, connection, msg):
        connection.send_result(msg["id"], state)

    @websocket_api.websocket_command({
        vol.Required("type"): DOMAIN + "/change",
        vol.Required("version"): int,
        vol.Required("action"): vol.In(["settings", "save", "remove", "wallet_save", "wallet_remove"]),
        vol.Required("fields"): dict,
    })
    @websocket_api.require_admin
    @websocket_api.async_response
    async def change(hass, connection, msg):
        nonlocal state
        async with lock:
            if msg["version"] != state["version"]:
                connection.send_error(msg["id"], "conflict", "Another device saved changes. Reload the card before saving.")
                return
            new = copy.deepcopy(state)
            fields = msg["fields"]
            try:
                if msg["action"] == "settings":
                    new["weights"] = weights(fields["weights"])
                    if "bill_types" in fields:
                        new["bill_types"] = category_labels(fields["bill_types"])
                    if "removed_types" in fields:
                        new["removed_types"] = category_labels(fields["removed_types"])
                else:
                    key = str(UUID(fields["key"]))
                    if msg["action"] in ("wallet_save", "wallet_remove"):
                        transaction = fields if msg["action"] == "wallet_save" else None
                        new["wallet"] = update_wallet(new.get("wallet", {}), key, transaction)
                    elif msg["action"] == "remove":
                        del new["bills"][key]
                    else:
                        new["bills"][key] = bill(fields)
            except (KeyError, TypeError, ValueError, AttributeError) as error:
                connection.send_error(msg["id"], "invalid", str(error))
                return
            new["version"] += 1
            await store.async_save(new)
            state = new
            connection.send_result(msg["id"], state)
    websocket_api.async_register_command(hass, get_state)
    websocket_api.async_register_command(hass, change)
    return True


async def async_setup_entry(hass, entry):
    """The shared ledger and frontend are initialized by async_setup."""
    return True
