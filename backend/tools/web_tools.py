"""Tools pour la navigation web et les recherches."""
import httpx
import re
from typing import Dict, Any, List, Optional
from dataclasses import dataclass
from urllib.parse import quote_plus, urlparse

from security.permissions import PermissionManager, ActionType
from security.audit import audit_logger


@dataclass
class WebResult:
    """Resultat d'une operation web."""
    success: bool
    content: str
    url: str
    title: str = ""
    error: str = ""


class WebBrowser:
    """Navigateur web securise."""
    
    # Domaines autorises par defaut
    ALLOWED_DOMAINS = {
        "wikipedia.org",
        "github.com",
        "stackoverflow.com",
        "doc.python.org",
        "developer.mozilla.org",
        "pytorch.org",
        "huggingface.co",
        "ollama.ai",
        "mistral.ai",
    }
    
    # Domaines bloques
    BLOCKED_DOMAINS = {
        "malware.com",
        "phishing.site",
        # Ajoutez vos domaines bloques ici
    }
    
    def __init__(self):
        self.permissions = PermissionManager()
        self.client = httpx.Client(
            timeout=30.0,
            follow_redirects=True,
            headers={
                "User-Agent": "SecureAgent/1.0 (Security Research Bot)"
            }
        )
    
    def _validate_url(self, url: str) -> tuple[bool, str]:
        """Valide une URL."""
        try:
            parsed = urlparse(url)
            domain = parsed.netloc.lower()
            
            # Verifier si le domaine est bloque
            for blocked in self.BLOCKED_DOMAINS:
                if blocked in domain:
                    return False, f"Domain {domain} is blocked"
            
            # Verifier le schema
            if parsed.scheme not in ("http", "https"):
                return False, f"Scheme {parsed.scheme} not allowed"
            
            return True, "URL valid"
        except Exception as e:
            return False, str(e)
    
    def fetch(self, url: str) -> WebResult:
        """Recupere le contenu d'une page web."""
        valid, msg = self._validate_url(url)
        if not valid:
            audit_logger.log_action_simple(
                "web_fetch", f"Fetch {url}", "blocked", {"reason": msg}
            )
            return WebResult(False, "", url, error=msg)
        
        allowed, reason, level = self.permissions.check_permission(
            ActionType.WEB_FETCH, {"url": url}
        )
        if not allowed:
            audit_logger.log_action_simple(
                "web_fetch", f"Fetch {url}", "blocked", {"reason": reason}
            )
            return WebResult(False, "", url, error=reason)
        
        try:
            audit_logger.log_action_simple(
                "web_fetch", f"Fetching {url}", "running"
            )
            
            response = self.client.get(url)
            response.raise_for_status()
            
            # Extraire le titre
            title_match = re.search(r'<title[^>]*>([^<]+)</title>', response.text, re.I)
            title = title_match.group(1).strip() if title_match else ""
            
            # Nettoyer le HTML (version simplifiee)
            content = re.sub(r'<script[^>]*>.*?</script>', '', response.text, flags=re.DOTALL | re.I)
            content = re.sub(r'<style[^>]*>.*?</style>', '', content, flags=re.DOTALL | re.I)
            content = re.sub(r'<[^>]+>', ' ', content)
            content = re.sub(r'\s+', ' ', content).strip()
            
            audit_logger.log_action_simple(
                "web_fetch", f"Fetched {url}", "success",
                {"size": len(content), "title": title}
            )
            
            return WebResult(True, content[:5000], url, title)  # Limiter a 5000 caracteres
            
        except httpx.HTTPError as e:
            audit_logger.log_action_simple(
                "web_fetch", f"Fetch {url}", "failed", {"error": str(e)}
            )
            return WebResult(False, "", url, error=str(e))
    
    def search(self, query: str, max_results: int = 5) -> WebResult:
        """Effectue une recherche web via DuckDuckGo (sans API)."""
        allowed, reason, level = self.permissions.check_permission(
            ActionType.WEB_SEARCH, {"query": query}
        )
        if not allowed:
            audit_logger.log_action_simple(
                "web_search", f"Search: {query}", "blocked", {"reason": reason}
            )
            return WebResult(False, "", "", error=reason)
        
        try:
            audit_logger.log_action_simple(
                "web_search", f"Searching: {query}", "running"
            )
            
            # Utiliser DuckDuckGo HTML (gratuit, pas d'API key requise)
            search_url = f"https://html.duckduckgo.com/html/?q={quote_plus(query)}"
            response = self.client.get(search_url)
            response.raise_for_status()
            
            # Parser les resultats (expression reguliere simplifiee)
            results = re.findall(
                r'<a rel="nofollow" class="result__a" href="([^"]+)">([^<]+)</a>',
                response.text
            )
            
            content = f"Recherche: {query}\n\nResultats:\n"
            for i, (url, title) in enumerate(results[:max_results], 1):
                content += f"{i}. {title}\n   {url}\n\n"
            
            audit_logger.log_action_simple(
                "web_search", f"Searched: {query}", "success",
                {"results": len(results)}
            )
            
            return WebResult(True, content, search_url, f"Recherche: {query}")
            
        except Exception as e:
            audit_logger.log_action_simple(
                "web_search", f"Search: {query}", "failed", {"error": str(e)}
            )
            return WebResult(False, "", "", error=str(e))
    
    def close(self):
        """Ferme le client HTTP."""
        self.client.close()
