from django.contrib import admin

from .models import City, Governorate, Shipment, ShippingRate

admin.site.register(Governorate)
admin.site.register(City)
admin.site.register(ShippingRate)
admin.site.register(Shipment)
