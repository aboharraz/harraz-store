from django.contrib import admin

from .models import (
    Brand, Category, Product, ProductImage, ProductVariant,
    Specification, UsedIPhone, UsedIPhoneImage,
)

admin.site.register(Category)
admin.site.register(Brand)
admin.site.register(Product)
admin.site.register(ProductVariant)
admin.site.register(ProductImage)
admin.site.register(Specification)
admin.site.register(UsedIPhone)
admin.site.register(UsedIPhoneImage)
