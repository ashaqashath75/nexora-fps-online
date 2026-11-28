
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const rooms = new Map();

function getRoom(id) {
  if (!rooms.has(id)) {
    rooms.set(id, {
      players: {},
      maxPlayers: 24
    });
  }
  return rooms.get(id);
}

io.on("connection", (socket) => {
  console.log("Player connected:", socket.id);

  socket.on("joinRoom", (roomId) => {
    if (typeof roomId !== "string" || !roomId.trim()) return;

    const room = getRoom(roomId);

    if (Object.keys(room.players).length >= room.maxPlayers) {
      socket.emit("roomFull");
      return;
    }

    const blue = Object.values(room.players)
      .filter(p => p.team === "blue").length;

    const red = Object.values(room.players)
      .filter(p => p.team === "red").length;

    if (blue >= 12 && red >= 12) {
      socket.emit("roomFull");
      return;
    }

    const team = blue <= red ? "blue" : "red";

    room.players[socket.id] = {
      id: socket.id,
      team,
      x: 0,
      y: 0,
      z: 0,
      health: 100
    };

    socket.join(roomId);
    socket.data.roomId = roomId;

    socket.emit("joinedRoom", {
      id: socket.id,
      team,
      players: room.players
    });

    socket.to(roomId).emit("playerJoined", room.players[socket.id]);
  });

  socket.on("playerUpdate", (data) => {
    const roomId = socket.data.roomId;
    if (!roomId || !data) return;

    const room = rooms.get(roomId);
    if (!room || !room.players[socket.id]) return;

    const player = room.players[socket.id];

    for (const key of ["x", "y", "z"]) {
      if (Number.isFinite(data[key])) {
        player[key] = data[key];
      }
    }

    socket.to(roomId).emit("playerMoved", player);
  });

  socket.on("disconnect", () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;

    const room = rooms.get(roomId);
    if (!room) return;

    delete room.players[socket.id];

    io.to(roomId).emit("playerLeft", socket.id);

    if (Object.keys(room.players).length === 0) {
      rooms.delete(roomId);
    }

    console.log("Player disconnected:", socket.id);
  });
});

app.get("/", (req, res) => {
  res.send("NEXORA FPS Online Server is running!");
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, "0.0.0.0", () => {
  console.log("NEXORA server running on port " + PORT);
});
