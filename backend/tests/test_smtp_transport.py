"""C-39: the real SMTP sender delivers over the wire to an in-process server."""

import socket

from aiosmtpd.controller import Controller
from aiosmtpd.handlers import Sink

from app.core.config import Settings
from app.services.email import EmailMessage, get_email_sender


class _Capture(Sink):
    def __init__(self) -> None:
        super().__init__()
        self.envelopes: list = []  # type: ignore[type-arg]

    async def handle_DATA(self, server, session, envelope):  # type: ignore[no-untyped-def]
        self.envelopes.append(envelope)
        return "250 OK"


def _free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


async def test_the_smtp_sender_delivers_the_message_to_the_server() -> None:
    handler = _Capture()
    port = _free_port()
    controller = Controller(handler, hostname="127.0.0.1", port=port)
    controller.start()
    try:
        settings = Settings(smtp_host="127.0.0.1", smtp_port=port, smtp_use_tls=False,
                            smtp_from="alerts@smartmaintenance.test")
        sender = get_email_sender(settings)
        await sender.send(EmailMessage(to="tech@example.com", subject="Weekly alert", text="Pump 3 is overdue."))
    finally:
        controller.stop()

    assert len(handler.envelopes) == 1
    envelope = handler.envelopes[0]
    assert envelope.rcpt_tos == ["tech@example.com"]
    assert envelope.mail_from == "alerts@smartmaintenance.test"
    content = envelope.content.decode("utf-8", errors="replace")
    assert "Subject: Weekly alert" in content
    assert "Pump 3 is overdue." in content
