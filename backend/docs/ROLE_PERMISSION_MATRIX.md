# Role–Permission Matrix (Phase 01 foundation)

Roles: OWNER, ADMINISTRATOR, STAFF, WHOLESALE_CUSTOMER, CUSTOMER.

| Capability                                   | OWNER | ADMIN | STAFF | WHOLESALE | CUSTOMER |
|----------------------------------------------|:-----:|:-----:|:-----:|:---------:|:--------:|
| Change any user's role                       |  yes  | yes*  |  no   |    no     |    no    |
| Grant the OWNER role                         |  yes  |  NO   |  no   |    no     |    no    |
| Change own role (self-promotion)             |  NO   |  NO   |  NO   |    NO     |    NO    |
| Approve wholesale accounts                   |  yes  |  yes  |  no   |    no     |    no    |
| Approve own wholesale status                 |  NO   |  NO   |  NO   |    NO     |    NO    |
| Access wholesale area (future, Phase 06)     |   —   |   —   |   —   | yes, only if is_wholesale_approved | no |
| Staff-level API access (future modules)      |  yes  |  yes  |  yes  |    no     |    no    |
| Owner-only analytics/config (future, Ph. 10) |  yes  |  NO   |  no   |    no     |    no    |

\* An administrator may assign non-OWNER roles only, and never to
themselves. Enforcement lives in apps/accounts/services.py and in the
DRF permission classes in apps/accounts/permissions.py
(IsOwner, IsAdministrator, IsOwnerOrAdministrator, IsStaffRole,
IsWholesaleCustomer). Frontend visibility is never authorization.

Django's is_staff / is_superuser remain separate Django-admin flags;
the business role above is authoritative for API/business rules.
A superuser created with createsuperuser is assigned role OWNER.

## Final Security Patch additions (2026-12-06)

| Capability | OWNER | ADMIN | STAFF | WHOLESALE | CUSTOMER |
|---|:--:|:--:|:--:|:--:|:--:|
| Activate/deactivate OWNER or ADMINISTRATOR accounts | yes (others only) | NO | no | no | no |
| Activate/deactivate STAFF / WHOLESALE / CUSTOMER accounts | yes | yes | no | no | no |
| Delete OWNER or ADMINISTRATOR accounts | yes (others only) | NO | no | no | no |
| Delete STAFF / WHOLESALE / CUSTOMER accounts | yes | yes | no | no | no |
| Delete own account via admin | NO | NO | NO | NO | NO |
| Bulk delete containing any protected target | yes* | NO (whole batch rejected) | no | no | no |
| Receive WHOLESALE_CUSTOMER via generic assign_role | NO — approve_wholesale() only, for every actor including OWNER |||||
| Assign Django groups / user_permissions | yes | NO | no | no | no |
| Change own sensitive fields (role, is_active, flags) | NO | NO | NO | NO | NO |

\* An owner bulk-deleting still cannot include their own account.
Django groups and model permissions are a SEPARATE axis from the
business roles above: they control Django admin/model access only,
grant no business role, and are granted by no business role.
Only an OWNER assigns them, because they can confer powerful
Django administrative capabilities.
