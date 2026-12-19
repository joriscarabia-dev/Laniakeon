"""Application GUI PySide6 pour l'AI Agent."""
import sys
import os
from pathlib import Path

# Ajouter le chemin backend
backend_dir = Path(__file__).parent.parent / "backend"
sys.path.insert(0, str(backend_dir))

from PySide6.QtWidgets import (
    QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout,
    QTextEdit, QPushButton, QLabel, QListWidget, QListWidgetItem,
    QSplitter, QFrame, QScrollArea, QGroupBox, QProgressBar,
    QMessageBox, QInputDialog, QSystemTrayIcon, QMenu
)
from PySide6.QtCore import Qt, QThread, Signal, QTimer, QUrl, QEvent
from PySide6.QtGui import QIcon, QFont, QColor, QPalette, QDesktopServices, QAction

import requests
import json


API_URL = "http://localhost:8000"


class AgentWorker(QThread):
    """Thread pour communiquer avec le backend sans bloquer l'UI."""
    
    status_updated = Signal(dict)
    tasks_updated = Signal(list)
    audit_updated = Signal(list)
    response_received = Signal(dict)
    error_occurred = Signal(str)
    
    def __init__(self):
        super().__init__()
        self.running = True
    
    def run(self):
        """Boucle de communication avec le backend."""
        while self.running:
            try:
                # Statut
                resp = requests.get(f"{API_URL}/status", timeout=2)
                if resp.status_code == 200:
                    self.status_updated.emit(resp.json())
                
                # Taches
                resp = requests.get(f"{API_URL}/tasks", timeout=2)
                if resp.status_code == 200:
                    self.tasks_updated.emit(resp.json().get("tasks", []))
                
                # Audit
                resp = requests.get(f"{API_URL}/audit?limit=20", timeout=2)
                if resp.status_code == 200:
                    self.audit_updated.emit(resp.json().get("entries", []))
                
            except requests.exceptions.ConnectionError:
                self.error_occurred.emit("Backend non accessible")
            except Exception as e:
                self.error_occurred.emit(str(e))
            
            self.msleep(2000)  # 2 secondes
    
    def stop(self):
        self.running = False
    
    def send_request(self, message: str):
        """Envoie une demande au backend."""
        try:
            resp = requests.post(
                f"{API_URL}/execute",
                json={"request": message},
                timeout=30
            )
            if resp.status_code == 200:
                self.response_received.emit(resp.json())
            else:
                self.error_occurred.emit(f"Erreur API: {resp.status_code}")
        except Exception as e:
            self.error_occurred.emit(str(e))
    
    def confirm_task(self, task_id: str, confirmed: bool):
        """Confirme ou refuse une tache."""
        try:
            resp = requests.post(
                f"{API_URL}/confirm",
                json={"task_id": task_id, "confirmed": confirmed},
                timeout=5
            )
            if resp.status_code == 200:
                return resp.json()
        except Exception as e:
            self.error_occurred.emit(str(e))
        return {"success": False}
    
    def reset_agent(self):
        """Reinitialise l'agent."""
        try:
            resp = requests.post(f"{API_URL}/reset", timeout=5)
            return resp.status_code == 200
        except:
            return False


class ChatWidget(QWidget):
    """Widget de chat pour l'interface."""
    
    message_sent = Signal(str)
    
    def __init__(self, parent=None):
        super().__init__(parent)
        self.init_ui()
    
    def init_ui(self):
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        
        # Zone de messages
        self.messages_display = QTextEdit()
        self.messages_display.setReadOnly(True)
        self.messages_display.setStyleSheet("""
            QTextEdit {
                background-color: #2b2b2b;
                color: #eeeeee;
                border: 1px solid #3c3c3c;
                border-radius: 5px;
                padding: 10px;
                font-size: 14px;
            }
        """)
        layout.addWidget(self.messages_display)
        
        # Zone de saisie
        input_layout = QHBoxLayout()
        
        self.input_field = QTextEdit()
        self.input_field.setMaximumHeight(60)
        self.input_field.setPlaceholderText("Decrivez votre demande...")
        self.input_field.setStyleSheet("""
            QTextEdit {
                background-color: #3c3c3c;
                color: #eeeeee;
                border: 1px solid #555555;
                border-radius: 5px;
                padding: 8px;
                font-size: 14px;
            }
        """)
        self.input_field.installEventFilter(self)
        input_layout.addWidget(self.input_field)
        
        self.send_button = QPushButton("Envoyer")
        self.send_button.setStyleSheet("""
            QPushButton {
                background-color: #0078d4;
                color: white;
                border: none;
                border-radius: 5px;
                padding: 10px 20px;
                font-size: 14px;
                font-weight: bold;
            }
            QPushButton:hover {
                background-color: #106ebe;
            }
            QPushButton:pressed {
                background-color: #005a9e;
            }
            QPushButton:disabled {
                background-color: #555555;
            }
        """)
        self.send_button.clicked.connect(self.on_send)
        input_layout.addWidget(self.send_button)
        
        layout.addLayout(input_layout)
        
        # Message de bienvenue
        self.add_message("assistant", 
            "Bonjour ! Je suis votre AI Agent.\n"
            "Decrivez moi la tache que vous souhaitez que j'effectue.")
    
    def eventFilter(self, obj, event):
        if obj == self.input_field and event.type() == QEvent.KeyPress:
            if event.key() == Qt.Key_Return and event.modifiers() == Qt.ControlModifier:
                self.on_send()
                return True
        return super().eventFilter(obj, event)
    
    def on_send(self):
        text = self.input_field.toPlainText().strip()
        if text:
            self.add_message("user", text)
            self.input_field.clear()
            self.message_sent.emit(text)
    
    def add_message(self, role: str, content: str):
        """Ajoute un message a l'affichage."""
        if role == "user":
            self.messages_display.append(
                f'<div style="background:#0078d4; color:white; padding:10px; '
                f'border-radius:10px; margin:5px; text-align:right;">'
                f'{content}</div>'
            )
        else:
            self.messages_display.append(
                f'<div style="background:#3c3c3c; color:#eeeeee; padding:10px; '
                f'border-radius:10px; margin:5px;">'
                f'{content}</div>'
            )
        # Scroll vers le bas
        self.messages_display.verticalScrollBar().setValue(
            self.messages_display.verticalScrollBar().maximum()
        )
    
    def set_loading(self, loading: bool):
        self.send_button.setEnabled(not loading)
        if loading:
            self.send_button.setText("...")
        else:
            self.send_button.setText("Envoyer")


class TaskPanel(QWidget):
    """Panneau affichant les taches en cours."""
    
    confirm_requested = Signal(str, bool)
    
    def __init__(self, parent=None):
        super().__init__(parent)
        self.init_ui()
    
    def init_ui(self):
        layout = QVBoxLayout(self)
        
        # Titre
        title = QLabel("Taches")
        title.setStyleSheet("font-size: 16px; font-weight: bold; color: #0078d4;")
        layout.addWidget(title)
        
        # Liste des taches
        self.task_list = QListWidget()
        self.task_list.setStyleSheet("""
            QListWidget {
                background-color: #2b2b2b;
                border: 1px solid #3c3c3c;
                border-radius: 5px;
            }
            QListWidget::item {
                padding: 10px;
                border-bottom: 1px solid #3c3c3c;
            }
            QListWidget::item:hover {
                background-color: #3c3c3c;
            }
        """)
        layout.addWidget(self.task_list)
    
    def update_tasks(self, tasks: list):
        """Met a jour la liste des taches."""
        self.task_list.clear()
        
        if not tasks:
            item = QListWidgetItem("Aucune tache en cours")
            item.setFlags(Qt.NoItemFlags)
            self.task_list.addItem(item)
            return
        
        for task in tasks:
            status = task.get("status", "pending")
            desc = task.get("description", "")
            task_id = task.get("id", "")
            
            status_text = {
                "pending": "[En attente]",
                "in_progress": "[En cours]",
                "completed": "[Termine]",
                "failed": "[Echoue]",
                "blocked": "[Bloque]"
            }.get(status, f"[{status}]")
            
            item_text = f"{status_text} {desc}"
            item = QListWidgetItem(item_text)
            
            # Couleur selon le statut
            colors = {
                "pending": "#6c757d",
                "in_progress": "#ffc107",
                "completed": "#28a745",
                "failed": "#dc3545",
                "blocked": "#fd7e14"
            }
            item.setForeground(QColor(colors.get(status, "#ffffff")))
            
            self.task_list.addItem(item)
    
    def get_selected_task(self):
        """Retourne l'ID de la tache selectionnee."""
        item = self.task_list.currentItem()
        if item:
            # Extraire l'ID du texte (format: [status] desc)
            # Pour simplifer, on utilise l'index
            row = self.task_list.row(item)
            return row
        return None


class AuditPanel(QWidget):
    """Panneau d'audit."""
    
    def __init__(self, parent=None):
        super().__init__(parent)
        self.init_ui()
    
    def init_ui(self):
        layout = QVBoxLayout(self)
        
        title = QLabel("Journal d'audit")
        title.setStyleSheet("font-size: 16px; font-weight: bold; color: #0078d4;")
        layout.addWidget(title)
        
        self.audit_display = QTextEdit()
        self.audit_display.setReadOnly(True)
        self.audit_display.setStyleSheet("""
            QTextEdit {
                background-color: #2b2b2b;
                color: #aaaaaa;
                border: 1px solid #3c3c3c;
                border-radius: 5px;
                padding: 10px;
                font-size: 12px;
                font-family: 'Consolas', monospace;
            }
        """)
        layout.addWidget(self.audit_display)
    
    def update_audit(self, entries: list):
        """Met a jour l'affichage de l'audit."""
        self.audit_display.clear()
        
        for entry in reversed(entries[-20:]):  # 20 dernieres entrees
            timestamp = entry.get("timestamp", "")[:19].replace("T", " ")
            action = entry.get("action_type", "")
            desc = entry.get("description", "")
            status = entry.get("status", "")
            
            status_icon = {
                "success": "OK",
                "failed": "ERR",
                "blocked": "BLK",
                "running": "RUN",
                "pending_confirmation": "WAIT"
            }.get(status, "INFO")
            
            self.audit_display.append(
                f'<span style="color:#666">{timestamp}</span> | '
                f'<span style="color:#0078d4">{action}</span> | '
                f'<span style="color:#888">{status_icon}</span> | '
                f'{desc}'
            )


class StatusBar(QWidget):
    """Barre de statut."""
    
    reset_requested = Signal()
    
    def __init__(self, parent=None):
        super().__init__(parent)
        self.init_ui()
    
    def init_ui(self):
        layout = QHBoxLayout(self)
        layout.setContentsMargins(10, 5, 10, 5)
        
        # Etat
        self.state_label = QLabel("Etat: Inactif")
        self.state_label.setStyleSheet("color: #888;")
        layout.addWidget(self.state_label)
        
        # File d'attente
        self.queue_label = QLabel("File: 0")
        self.queue_label.setStyleSheet("color: #888;")
        layout.addWidget(self.queue_label)
        
        layout.addStretch()
        
        # Bouton reset
        self.reset_button = QPushButton("Reinitialiser")
        self.reset_button.setStyleSheet("""
            QPushButton {
                background-color: #e94560;
                color: white;
                border: none;
                border-radius: 3px;
                padding: 5px 15px;
            }
            QPushButton:hover {
                background-color: #ff6b81;
            }
        """)
        self.reset_button.clicked.connect(lambda: self.reset_requested.emit())
        layout.addWidget(self.reset_button)
    
    def update_status(self, status: dict):
        state = status.get("state", "idle")
        queue = status.get("queue_length", 0)
        
        state_names = {
            "idle": "Inactif",
            "thinking": "Reflexion",
            "planning": "Planification",
            "executing": "Execution",
            "waiting_confirmation": "Attente confirmation",
            "completed": "Termine",
            "failed": "Erreur"
        }
        
        colors = {
            "idle": "#6c757d",
            "thinking": "#17a2b8",
            "planning": "#ffc107",
            "executing": "#28a745",
            "waiting_confirmation": "#fd7e14",
            "completed": "#28a745",
            "failed": "#dc3545"
        }
        
        self.state_label.setText(f"Etat: {state_names.get(state, state)}")
        self.state_label.setStyleSheet(f"color: {colors.get(state, '#888')}; font-weight: bold;")
        self.queue_label.setText(f"File: {queue}")


class MainWindow(QMainWindow):
    """Fenetre principale de l'application."""
    
    def __init__(self):
        super().__init__()
        self.setWindowTitle("AI Agent")
        self.setGeometry(100, 100, 1200, 800)
        
        # Style global
        self.setStyleSheet("""
            QMainWindow {
                background-color: #1e1e1e;
            }
            QWidget {
                background-color: #1e1e1e;
                color: #eeeeee;
                font-family: 'Segoe UI', sans-serif;
            }
            QGroupBox {
                border: 1px solid #3c3c3c;
                border-radius: 5px;
                margin-top: 10px;
                padding-top: 10px;
                font-weight: bold;
            }
            QGroupBox::title {
                subcontrol-origin: margin;
                left: 10px;
                padding: 0 5px;
                color: #0078d4;
            }
        """)
        
        # Worker pour le backend
        self.worker = AgentWorker()
        self.worker.status_updated.connect(self.on_status_updated)
        self.worker.tasks_updated.connect(self.on_tasks_updated)
        self.worker.audit_updated.connect(self.on_audit_updated)
        self.worker.response_received.connect(self.on_response_received)
        self.worker.error_occurred.connect(self.on_error)
        
        self.init_ui()
        self.init_menu()
        
        # Demarrer le worker
        self.worker.start()
    
    def init_ui(self):
        # Widget central
        central = QWidget()
        self.setCentralWidget(central)
        
        main_layout = QVBoxLayout(central)
        main_layout.setContentsMargins(10, 10, 10, 10)
        main_layout.setSpacing(10)
        
        # Splitter principal
        splitter = QSplitter(Qt.Horizontal)
        
        # Colonne gauche : Chat
        left_panel = QWidget()
        left_layout = QVBoxLayout(left_panel)
        left_layout.setContentsMargins(0, 0, 0, 0)
        
        self.chat_widget = ChatWidget()
        self.chat_widget.message_sent.connect(self.on_send_message)
        left_layout.addWidget(self.chat_widget)
        
        splitter.addWidget(left_panel)
        
        # Colonne droite : Panneaux
        right_panel = QWidget()
        right_layout = QVBoxLayout(right_panel)
        right_layout.setContentsMargins(0, 0, 0, 0)
        right_layout.setSpacing(10)
        
        self.task_panel = TaskPanel()
        right_layout.addWidget(self.task_panel)
        
        self.audit_panel = AuditPanel()
        right_layout.addWidget(self.audit_panel)
        
        splitter.addWidget(right_panel)
        
        splitter.setSizes([700, 400])
        main_layout.addWidget(splitter)
        
        # Barre de statut
        self.status_bar = StatusBar()
        self.status_bar.reset_requested.connect(self.on_reset)
        main_layout.addWidget(self.status_bar)
    
    def init_menu(self):
        menubar = self.menuBar()
        menubar.setStyleSheet("""
            QMenuBar {
                background-color: #2b2b2b;
                color: #eeeeee;
            }
            QMenuBar::item {
                padding: 5px 10px;
                background-color: transparent;
            }
            QMenuBar::item:selected {
                background-color: #3c3c3c;
            }
            QMenu {
                background-color: #2b2b2b;
                border: 1px solid #3c3c3c;
            }
            QMenu::item {
                padding: 5px 20px;
            }
            QMenu::item:selected {
                background-color: #0078d4;
            }
        """)
        
        # Menu Fichier
        file_menu = menubar.addMenu("Fichier")
        
        reset_action = QAction("Reinitialiser", self)
        reset_action.triggered.connect(self.on_reset)
        file_menu.addAction(reset_action)
        
        file_menu.addSeparator()
        
        quit_action = QAction("Quitter", self)
        quit_action.triggered.connect(self.close)
        file_menu.addAction(quit_action)
        
        # Menu Aide
        help_menu = menubar.addMenu("Aide")
        
        about_action = QAction("A propos", self)
        about_action.triggered.connect(self.show_about)
        help_menu.addAction(about_action)
        
        doc_action = QAction("Documentation", self)
        doc_action.triggered.connect(lambda: QDesktopServices.openUrl(
            QUrl("http://localhost:8000/docs")
        ))
        help_menu.addAction(doc_action)
    
    def on_send_message(self, message: str):
        """Envoie un message au backend."""
        self.chat_widget.set_loading(True)
        self.worker.send_request(message)
    
    def on_response_received(self, response: dict):
        """Recupere la reponse du backend."""
        self.chat_widget.set_loading(False)
        
        message = response.get("message", "Tache executee")
        self.chat_widget.add_message("assistant", message)
        
        # Afficher les resultats
        results = response.get("results", [])
        for result in results:
            if result.get("output"):
                self.chat_widget.add_message("assistant", 
                    f"Sortie:\n{result['output'][:500]}")
            if result.get("content"):
                self.chat_widget.add_message("assistant",
                    f"Contenu:\n{result['content'][:500]}")
    
    def on_status_updated(self, status: dict):
        self.status_bar.update_status(status)
    
    def on_tasks_updated(self, tasks: list):
        self.task_panel.update_tasks(tasks)
    
    def on_audit_updated(self, entries: list):
        self.audit_panel.update_audit(entries)
    
    def on_error(self, error: str):
        self.chat_widget.set_loading(False)
        self.chat_widget.add_message("assistant", f"Erreur: {error}")
    
    def on_reset(self):
        reply = QMessageBox.question(
            self, "Confirmation",
            "Reinitialiser l'agent ?",
            QMessageBox.Yes | QMessageBox.No
        )
        if reply == QMessageBox.Yes:
            if self.worker.reset_agent():
                self.chat_widget.add_message("assistant", "Agent reinitialise")
            else:
                self.chat_widget.add_message("assistant", "Erreur lors de la reinitialisation")
    
    def show_about(self):
        QMessageBox.about(
            self, "A propos",
            "<h2>AI Agent</h2>"
            "<p>Assistant IA securise pour Windows</p>"
            "<p>Version 1.0.0</p>"
            "<p>Interface PySide6</p>"
        )
    
    def closeEvent(self, event):
        self.worker.stop()
        self.worker.wait()
        event.accept()


def main():
    app = QApplication(sys.argv)
    app.setStyle("Fusion")
    
    # Palette sombre
    palette = QPalette()
    palette.setColor(QPalette.Window, QColor(30, 30, 30))
    palette.setColor(QPalette.WindowText, QColor(238, 238, 238))
    palette.setColor(QPalette.Base, QColor(43, 43, 43))
    palette.setColor(QPalette.AlternateBase, QColor(53, 53, 53))
    palette.setColor(QPalette.ToolTipBase, QColor(238, 238, 238))
    palette.setColor(QPalette.ToolTipText, QColor(238, 238, 238))
    palette.setColor(QPalette.Text, QColor(238, 238, 238))
    palette.setColor(QPalette.Button, QColor(53, 53, 53))
    palette.setColor(QPalette.ButtonText, QColor(238, 238, 238))
    palette.setColor(QPalette.BrightText, QColor(255, 0, 0))
    palette.setColor(QPalette.Link, QColor(0, 120, 215))
    palette.setColor(QPalette.Highlight, QColor(0, 120, 215))
    palette.setColor(QPalette.HighlightedText, QColor(255, 255, 255))
    app.setPalette(palette)
    
    window = MainWindow()
    window.show()
    
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
