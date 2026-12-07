from app.modules.events.providers.catalog import CatalogProvider
from app.modules.events.providers.seatgeek import SeatGeekProvider
from app.modules.events.providers.ticketmaster import TicketmasterProvider


def configured(settings):
    if settings.events_provider == "catalog":
        return settings.supabase_configured
    credential = (
        settings.seatgeek_client_id
        if settings.events_provider == "seatgeek"
        else settings.ticketmaster_api_key
    )
    return bool(settings.events_live_enabled and credential.get_secret_value())


def make_provider(settings, quota):
    if settings.events_provider == "catalog":
        return CatalogProvider()
    provider = SeatGeekProvider if settings.events_provider == "seatgeek" else TicketmasterProvider
    return provider(settings, quota)
