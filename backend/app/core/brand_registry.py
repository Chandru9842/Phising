"""
PhishShield Indian Banking Official Domain and Brand Impersonation Registry
Dynamically loads the complete 127-bank official RBI registry from indian_banks.json
"""

import json
import os
from typing import List, Dict, Optional, Any

_REGISTRY_PATH = os.path.join(os.path.dirname(__file__), "indian_banks.json")


def _infer_category(name: str, domains: List[str]) -> str:
    n = name.lower()
    if "payments bank" in n:
        return "Payments Bank"
    if "small finance" in n:
        return "Small Finance Bank"
    if "grameen" in n or "grameena" in n or "gramin" in n or "grama" in n or "rural bank" in n:
        return "Regional Rural Bank"
    if "local area" in n or " lab " in n:
        return "Local Area Bank"
    if any(k in n for k in ["nabard", "export-import", "housing bank", "sidbi"]):
        return "All-India Financial Institution"
    if any(k in n for k in [
        "state bank of india", "bank of baroda", "bank of india", "bank of maharashtra",
        "canara bank", "central bank of india", "indian bank", "indian overseas bank",
        "punjab & sind", "punjab national bank", "uco bank", "union bank of india"
    ]):
        return "Public Sector Bank"
    if any(d.endswith(".bank.in") for d in domains) and any(k in n for k in [
        "axis", "bandhan", "csb", "city union", "dcb", "dhanlaxmi", "federal",
        "hdfc", "icici", "indusind", "idfc", "jammu & kashmir", "karnataka bank",
        "karur vysya", "kotak", "nainital", "rbl", "south indian", "tamilnad",
        "yes bank", "idbi"
    ]):
        return "Private Sector Bank"
    return "Foreign / Scheduled Bank"


def load_indian_banking_registry() -> List[Dict[str, Any]]:
    with open(_REGISTRY_PATH, "r", encoding="utf-8") as f:
        raw_banks = json.load(f)

    registry: List[Dict[str, Any]] = []
    for entry in raw_banks:
        name = entry["name"]
        domains = [d.lower().strip() for d in entry.get("domains", []) if d]
        tokens = [t.lower().strip() for t in entry.get("tokens", []) if t]
        primary_domain = domains[0] if domains else ""
        registry.append({
            "name": name,
            "domains": domains,
            "tokens": tokens,
            # Legacy compatibility fields used by existing scanners & frontend
            "brand_name": name,
            "primary_domain": primary_domain,
            "official_domains": domains,
            "keywords": tokens,
            "category": _infer_category(name, domains),
        })
    return registry


INDIAN_BANKING_REGISTRY: List[Dict[str, Any]] = load_indian_banking_registry()


def get_bank_by_name(name: str) -> Optional[Dict[str, Any]]:
    target = name.lower().strip()
    for bank in INDIAN_BANKING_REGISTRY:
        if bank["brand_name"].lower() == target:
            return bank
    return None


def is_official_domain(domain: str) -> bool:
    """Check whether a registered domain or hostname matches an official bank entry."""
    domain = domain.lower().strip()
    if domain.startswith("www."):
        domain = domain[4:]
    for bank in INDIAN_BANKING_REGISTRY:
        for official in bank["official_domains"]:
            if domain == official or domain.endswith("." + official):
                return True
    return False


def is_unlisted_commercial_tld_impersonation(hostname: str) -> Optional[Dict[str, Any]]:
    """
    Implements the .bank.in zero-trust rule:
    If a URL contains a bank token on an unlisted .com, .in, .xyz, .top, or .net domain
    (and is not in the official registry), flag it as brand impersonation.
    """
    host = hostname.lower().strip()
    if is_official_domain(host):
        return None
    suspicious_suffixes = (".com", ".in", ".xyz", ".top", ".net")
    if not host.endswith(suspicious_suffixes):
        return None
    for bank in INDIAN_BANKING_REGISTRY:
        for token in bank["tokens"]:
            if len(token) >= 4 and token in host:
                return bank
    return None


def get_all_official_domains() -> List[str]:
    all_domains = []
    for bank in INDIAN_BANKING_REGISTRY:
        all_domains.extend(bank["official_domains"])
    return sorted(list(set(all_domains)))
