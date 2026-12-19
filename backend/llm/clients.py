"""Client LLM pour API cloud (Mistral, OpenAI, etc.)."""
import os
from typing import Dict, Any, List, Optional, Generator
from dataclasses import dataclass
import json

from security.audit import audit_logger


@dataclass
class LLMResponse:
    """Reponse du LLM."""
    content: str
    model: str
    usage: Dict[str, int]
    finish_reason: str


class LLMClient:
    """Client LLM abstrait."""
    
    def __init__(self, api_key: str = None, model: str = "mistral-large-latest"):
        self.api_key = api_key or os.getenv("MISTRAL_API_KEY", "")
        self.model = model
    
    def chat(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 2000
    ) -> LLMResponse:
        """Envoie des messages au LLM."""
        raise NotImplementedError
    
    def chat_stream(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 2000
    ) -> Generator[str, None, None]:
        """Stream les reponses du LLM."""
        raise NotImplementedError


class MistralClient(LLMClient):
    """Client pour l'API Mistral AI."""
    
    def __init__(self, api_key: str = None, model: str = "mistral-large-latest"):
        super().__init__(api_key, model)
        self.base_url = "https://api.mistral.ai/v1"
    
    def chat(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 2000
    ) -> LLMResponse:
        """Envoie des messages a l'API Mistral."""
        if not self.api_key:
            raise ValueError("Mistral API key not provided")
        
        import httpx
        
        payload = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json"
        }
        
        try:
            audit_logger.log_action_simple(
                "llm_call", f"Mistral chat ({self.model})", "running",
                {"messages": len(messages)}
            )
            
            with httpx.Client() as client:
                response = client.post(
                    f"{self.base_url}/chat/completions",
                    json=payload,
                    headers=headers,
                    timeout=60.0
                )
                response.raise_for_status()
                data = response.json()
            
            choice = data["choices"][0]
            usage = data.get("usage", {})
            
            audit_logger.log_action_simple(
                "llm_call", f"Mistral chat completed", "success",
                {"tokens": usage.get("total_tokens", 0)}
            )
            
            return LLMResponse(
                content=choice["message"]["content"],
                model=self.model,
                usage=usage,
                finish_reason=choice.get("finish_reason", "stop")
            )
            
        except Exception as e:
            audit_logger.log_action_simple(
                "llm_call", f"Mistral chat failed", "failed", {"error": str(e)}
            )
            raise
    
    def chat_stream(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 2000
    ) -> Generator[str, None, None]:
        """Stream les reponses de l'API Mistral."""
        if not self.api_key:
            raise ValueError("Mistral API key not provided")
        
        import httpx
        
        payload = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": True
        }
        
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json"
        }
        
        with httpx.Client() as client:
            with client.stream(
                "POST",
                f"{self.base_url}/chat/completions",
                json=payload,
                headers=headers,
                timeout=60.0
            ) as response:
                for line in response.iter_lines():
                    if line:
                        if line.startswith("data: "):
                            data = line[6:]
                            if data == "[DONE]":
                                break
                            try:
                                chunk = json.loads(data)
                                if "choices" in chunk and len(chunk["choices"]) > 0:
                                    delta = chunk["choices"][0].get("delta", {})
                                    if "content" in delta:
                                        yield delta["content"]
                            except json.JSONDecodeError:
                                pass


class OpenAIClient(LLMClient):
    """Client pour l'API OpenAI."""
    
    def __init__(self, api_key: str = None, model: str = "gpt-4"):
        super().__init__(api_key, model)
        self.base_url = "https://api.openai.com/v1"
    
    def chat(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 2000
    ) -> LLMResponse:
        """Envoie des messages a l'API OpenAI."""
        if not self.api_key:
            raise ValueError("OpenAI API key not provided")
        
        import httpx
        
        payload = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json"
        }
        
        try:
            with httpx.Client() as client:
                response = client.post(
                    f"{self.base_url}/chat/completions",
                    json=payload,
                    headers=headers,
                    timeout=60.0
                )
                response.raise_for_status()
                data = response.json()
            
            choice = data["choices"][0]
            
            return LLMResponse(
                content=choice["message"]["content"],
                model=self.model,
                usage=data.get("usage", {}),
                finish_reason=choice.get("finish_reason", "stop")
            )
            
        except Exception as e:
            audit_logger.log_action_simple(
                "llm_call", f"OpenAI chat failed", "failed", {"error": str(e)}
            )
            raise


class LocalLLMClient(LLMClient):
    """Client pour LLM local via Ollama ou vLLM."""
    
    def __init__(self, model: str = "qwen2.5:72b", base_url: str = "http://localhost:11434"):
        super().__init__(model=model)
        self.base_url = base_url
    
    def chat(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 2000
    ) -> LLMResponse:
        """Envoie des messages a un modele local via Ollama."""
        import httpx
        
        # Convertir messages au format Ollama
        prompt = ""
        for msg in messages:
            role = msg.get("role", "user")
            content = msg.get("content", "")
            if role == "system":
                prompt += f"System: {content}\n\n"
            elif role == "user":
                prompt += f"Human: {content}\n\n"
            elif role == "assistant":
                prompt += f"Assistant: {content}\n\n"
        prompt += "Assistant:"
        
        payload = {
            "model": self.model,
            "prompt": prompt,
            "stream": False,
            "options": {
                "temperature": temperature,
                "num_predict": max_tokens,
            }
        }
        
        try:
            with httpx.Client() as client:
                response = client.post(
                    f"{self.base_url}/api/generate",
                    json=payload,
                    timeout=120.0
                )
                response.raise_for_status()
                data = response.json()
            
            return LLMResponse(
                content=data.get("response", ""),
                model=self.model,
                usage={"total_tokens": data.get("eval_count", 0)},
                finish_reason="stop"
            )
            
        except Exception as e:
            audit_logger.log_action_simple(
                "llm_call", f"Local LLM call failed", "failed", {"error": str(e)}
            )
            raise
