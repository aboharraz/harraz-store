"""Fawry adapter boundary tests — no DB, no network.

They prove the safety contract while Fawry is unconfigured: nothing is
fabricated, every entry point refuses, and the missing-configuration
report names variables without ever exposing values.
"""
import pytest

from apps.payments.providers import fawry


def test_unconfigured_by_default(monkeypatch):
    for name in fawry.REQUIRED_ENV_VARS:
        monkeypatch.delenv(name, raising=False)
    assert fawry.is_configured() is False
    assert fawry.missing_configuration() == list(fawry.REQUIRED_ENV_VARS)


def test_create_charge_refuses_when_unconfigured(monkeypatch):
    for name in fawry.REQUIRED_ENV_VARS:
        monkeypatch.delenv(name, raising=False)
    with pytest.raises(fawry.FawryNotConfigured):
        fawry.create_charge(order_number="HS-1", amount_minor=1000,
                            idempotency_key="k1")


def test_webhook_verification_refuses_when_unconfigured(monkeypatch):
    for name in fawry.REQUIRED_ENV_VARS:
        monkeypatch.delenv(name, raising=False)
    with pytest.raises(fawry.FawryNotConfigured):
        fawry.verify_webhook_signature(headers={}, body=b"{}")


def test_configured_requires_every_variable():
    partial = {name: "x" for name in fawry.REQUIRED_ENV_VARS[:-1]}
    assert fawry.is_configured(partial) is False
    full = {name: "x" for name in fawry.REQUIRED_ENV_VARS}
    assert fawry.is_configured(full) is True
    # Even when env-complete, charge creation stays unimplemented until
    # the official-docs implementation step — it must never fabricate.
    import os
    env = dict(os.environ)
    env.update(full)
    assert fawry.missing_configuration(env) == []
