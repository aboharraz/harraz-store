from django.contrib import admin

from .models import Address, CustomerProfile, WholesaleApplication

admin.site.register(CustomerProfile)
admin.site.register(Address)
admin.site.register(WholesaleApplication)
