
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
const MAX_PLAYERS = 24;
const TEAM_LIMIT = 12;

function getRoom(roomId) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, { players: {} });
  }
  return rooms.get(roomId);
}

function countTeam(room, team) {
  return Object.values(room.players)
    .filter(p => p.team === team).length;
}

io.on("connection", socket => {
  console.log("Connected:", socket.id);

  socket.on("joinRoom", roomId => {
    if (socket.data.roomId) return;

    if (typeof roomId !== "string" ||
        !roomId.trim() ||
        roomId.length > 40) return;

    const room = getRoom(roomId);

    if (Object.keys(room.players).length >= MAX_PLAYERS) {
      socket.emit("roomFull");
      return;
    }

    const blue = countTeam(room, "blue");
    const red = countTeam(room, "red");

    if (blue >= TEAM_LIMIT && red >= TEAM_LIMIT) {
      socket.emit("roomFull");
      return;
    }

    const team = blue <= red ? "blue" : "red";

    const player = {
      id: socket.id,
      team,
      x: 0,
      y: 0,
      z: 0,
      a: 0,
      health: 100,
      alive: true,
      character: 0,
      kills: 0,
      deaths: 0
    };

    room.players[socket.id] = player;

    socket.join(roomId);
    socket.data.roomId = roomId;

    socket.emit("joinedRoom", {
      id: socket.id,
      team,
      players: room.players
    });

    socket.to(roomId).emit("playerJoined", player);

    console.log("Joined:", socket.id, team);
  });

  socket.on("playerUpdate", data => {
    const roomId = socket.data.roomId;
    if (!roomId || !data) return;

    const room = rooms.get(roomId);
    const player = room?.players[socket.id];

    if (!player || !player.alive) return;

    for (const key of ["x", "y", "z", "a"]) {
      if (Number.isFinite(data[key])) {
        player[key] = data[key];
      }
    }

    if (Number.isInteger(data.character) &&
        data.character >= 0 &&
        data.character <= 20) {
      player.character = data.character;
    }

    socket.to(roomId).emit("playerMoved", player);
  });

  socket.on("playerShoot", data => {
    const roomId = socket.data.roomId;
    if (!roomId || !data) return;

    const room = rooms.get(roomId);
    if (!room || !room.players[socket.id]) return;

    socket.to(roomId).emit("playerShoot", {
      id: socket.id,
      x: data.x,
      y: data.y,
      z: data.z
    });
  });

  socket.on("playerHit", data => {
    const roomId = socket.data.roomId;
    if (!roomId || !data) return;

    const room = rooms.get(roomId);
    const attacker = room?.players[socket.id];
    const target = room?.players[data.targetId];

    if (!attacker || !target || !attacker.alive ||
        !target.alive || attacker.team === target.team) return;

    const damage = Math.max(
      0,
      Math.min(50, Number(data.damage) || 0)
    );

    if (!damage) return;

    target.health = Math.max(0, target.health - damage);

    if (target.health <= 0) {
      target.alive = false;
      target.deaths++;
      attacker.kills++;

      io.to(roomId).emit("playerDied", {
        id: target.id,
        killer: attacker.id,
        health: 0,
        kills: attacker.kills,
        deaths: target.deaths
      });
    } else {
      io.to(roomId).emit("playerDamaged", {
        id: target.id,
        health: target.health
      });
    }
  });

  socket.on("playerRespawn", () => {
    const roomId = socket.data.roomId;
    const player = rooms.get(roomId)?.players[socket.id];

    if (!player || player.alive) return;

    player.health = 100;
    player.alive = true;

    io.to(roomId).emit("playerRespawned", player);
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

    console.log("Disconnected:", socket.id);
  });
});

app.get("/", (req, res) => {
  res.send("NEXORA FPS Online Server is running!");
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, "0.0.0.0", () => {
  console.log("NEXORA Online Server running on port " + PORT);
});
