from urllib.parse import urlsplit

TICKET_DOMAINS = (
    "ticketmaster.com",
    "ticketmaster.ca",
    "ticketmaster.co.uk",
    "ticketmaster.ie",
    "ticketmaster.de",
    "ticketmaster.fr",
    "ticketmaster.es",
    "ticketmaster.it",
    "ticketmaster.nl",
    "ticketmaster.be",
    "ticketmaster.at",
    "ticketmaster.ch",
    "ticketmaster.se",
    "ticketmaster.no",
    "ticketmaster.dk",
    "ticketmaster.fi",
    "ticketmaster.pl",
    "ticketmaster.cz",
    "ticketmaster.com.au",
    "ticketmaster.co.nz",
    "ticketmaster.com.mx",
    "seatgeek.com",
    "sydneyoperahouse.com",
    "harpa.is",
    "berliner-philharmoniker.de",
    "philharmoniedeparis.fr",
    "operaen.no",
    "kew.org",
    "gardensbythebay.com.sg",
    "centrepompidou.fr",
)


def ticket_url(value):
    if not isinstance(value, str) or len(value) > 2048 or any(ord(c) < 33 for c in value):
        return None
    try:
        u = urlsplit(value)
        if (
            u.scheme != "https"
            or u.username
            or u.password
            or u.port not in (None, 443)
            or u.hostname not in {h for d in TICKET_DOMAINS for h in (d, "www." + d)}
            or not u.path
            or "\\" in value
        ):
            return None
        # Never accept redirect parameters. Provider event identity stays in the path.
        return u._replace(query="", fragment="").geturl()
    except ValueError:
        return None


def image_url(value):
    if not isinstance(value, str) or len(value) > 2048:
        return None
    try:
        u = urlsplit(value)
        if (
            u.scheme == "https"
            and u.hostname == "s1.ticketm.net"
            and u.port in (None, 443)
            and not u.username
            and not u.password
            and u.path.startswith("/dam/")
            and not u.query
            and not u.fragment
            and "\\" not in value
        ):
            return value
    except ValueError:
        pass
    return None
