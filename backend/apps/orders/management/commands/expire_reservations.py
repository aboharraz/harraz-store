"""Expire stale stock reservations (schedule externally, e.g. cron).

Cancels PLACED orders holding a reservation older than
ORDER_RESERVATION_EXPIRY_HOURS (default 48; guest orders use
GUEST_RESERVATION_EXPIRY_HOURS, default 12) and releases tracked
stock. Idempotent; safe to run repeatedly.
"""
from django.core.management.base import BaseCommand

from apps.orders.services import expire_reservations


class Command(BaseCommand):
    help = "Cancel PLACED orders whose stock reservation has expired."

    def add_arguments(self, parser):
        parser.add_argument("--hours", type=int, default=None,
                            help="Override ORDER_RESERVATION_EXPIRY_HOURS")
        parser.add_argument("--dry-run", action="store_true")

    def handle(self, *args, **options):
        expired = expire_reservations(hours=options["hours"],
                                      dry_run=options["dry_run"])
        verb = "Would expire" if options["dry_run"] else "Expired"
        self.stdout.write(f"{verb} {len(expired)} order(s): "
                          f"{', '.join(expired) or '-'}")
